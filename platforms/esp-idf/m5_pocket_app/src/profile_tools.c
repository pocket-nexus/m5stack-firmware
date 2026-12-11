/* Tools of the frame profiler: scripted input, accelerometer injection, a
 * screenshot and a program counter sampler, driven by lines on the USB
 * Serial/JTAG port.
 *
 *   t <x> <y>                    contact down at a logical position, held
 *   u                            contact up
 *   p <x> <y> [frames]           tap: down for `frames` frames (default 3)
 *   w <x0> <y0> <x1> <y1> <frames>   swipe over `frames` frames, then up
 *   k <mask> [frames]            hold POCKET_BTN_* bits (hex); 0 frames = hold
 *   r <request>                  dispatch a request to the program's handler
 *                                from the app task, as the application does
 *   i <ax> <ay> <az> [frames]    accelerometer sample in g on the board's
 *                                axes for `frames` frames; 0 = until `i off`
 *   i ramp <ax0> <ay0> <az0> <ax1> <ay1> <az1> <frames>
 *                                from the first sample to the second over
 *                                `frames` frames, then the second until
 *                                `i off`
 *   i off                        the board's own samples again
 *   s                            dump the next presented frame
 *   c <ms>                       sample the app task's PC for `ms`, then dump
 *
 * The sampler is a 997 us timer whose interrupt runs on the app task's core
 * and reads the interrupted PC and return address from the frame the
 * interrupt entry saved in the task's TCB. The dump lists every distinct
 * (stage, pc, return address) with its count; resolve the addresses with
 * addr2line on the firmware ELF.
 *
 * The screenshot makes the next tick repaint the whole frame (a new buffer
 * generation in the display wrapper) and copies each flushed region of that
 * tick into a frame-sized buffer before the display's flush reads it. After
 * the tick the app task writes the copy to the USB Serial/JTAG port:
 *
 *   m5_prof: S begin <width> <height> rgb565le <bytes>
 *   <base64 of the bytes, 76 characters per line>
 *   m5_prof: S end <CRC-32 of the bytes, 8 hex digits>
 *
 * or "m5_prof: S error <reason>". rgb565le is the renderer's RGB565 (red in
 * bits 15-11, blue in bits 4-0), low byte first, row after row without
 * padding: the bytes of a staged render buffer. A display with byte_swap set
 * sends those bytes swapped to the panel. */
#include "profile.h"

#if CONFIG_M5_POCKET_APP_PROFILE

#include "driver/gptimer.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_rom_crc.h"
#include "esp_timer.h"
#include "freertos/queue.h"
#include "hal/usb_serial_jtag_ll.h"
#include "m5_pocket/bridge.h"
#include <fcntl.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#if CONFIG_IDF_TARGET_ARCH_XTENSA
#include "xtensa_context.h"
#else
#include "riscv/rvruntime-frames.h"
#endif

static const char *TAG = "m5_prof";

#define SAMPLE_PERIOD_US 997
#define SAMPLE_CAPACITY 20000u
/* Stage recorded for a sample taken on the app task outside a tick. */
#define STAGE_OUTSIDE M5_POCKET_STAGE_COUNT

/* -------------------------------- input ---------------------------------- */

typedef struct {
  char kind; /* t, u, p, w, k, r, i, s */
  char mode; /* i: 'h' hold, 'r' ramp, 'o' off */
  float x0, y0, x1, y1;
  float a0[3], a1[3]; /* i: accelerometer samples, g */
  uint32_t frames, buttons;
  char text[72]; /* r */
} input_command;

static QueueHandle_t commands;

/* Script state, read and written on the app task. */
static struct {
  bool down;
  float x, y, x0, y0, x1, y1;
  uint32_t step, steps;
  uint32_t buttons, button_frames;
} script;

/* Accelerometer injection, on the app task. A sample moves from `from` to
 * `to` over `steps` frames (0: `to` at once); `frames` counts down the
 * frames left of a hold, 0 holds until `i off`. */
static struct {
  bool active;
  float from[3], to[3];
  uint32_t step, steps, frames;
} motion;

enum { SHOT_IDLE, SHOT_REQUESTED, SHOT_ARMED, SHOT_CAPTURING, SHOT_CAPTURED };

/* Screenshot state, on the app task: requested by `s`, armed after a tick
 * (buffer allocated), capturing from the next frame identity or acquire,
 * captured when the copied regions cover the frame, dumped after the tick
 * that captured it. */
static struct {
  uint32_t state, ticks;
  uint64_t repaints; /* the generation offset reported to the runtime */
  uint32_t width, height;
  uint8_t *pixels;        /* width x height RGB565, width * 2 bytes per row */
  size_t copied, pending; /* pixels copied: flushes accepted, this flush */
  const pocket_surface *surface; /* the target of the last acquire */
} shot;

/* Commands that arrived since the last call; both the input poll and the
 * motion hook take them, whichever runs first in the frame. */
static void take_commands(void) {
  input_command command;
  while (xQueueReceive(commands, &command, 0) == pdTRUE) {
    switch (command.kind) {
    case 't':
      script.down = true;
      script.steps = 0;
      script.x = command.x0;
      script.y = command.y0;
      break;
    case 'u':
      script.down = false;
      script.steps = 0;
      break;
    case 'p':
    case 'w':
      script.down = true;
      script.x0 = command.x0;
      script.y0 = command.y0;
      script.x1 = command.x1;
      script.y1 = command.y1;
      script.step = 0;
      script.steps = command.frames ? command.frames : 1;
      break;
    case 'k':
      script.buttons = command.buttons;
      script.button_frames = command.frames;
      break;
    case 'r':
      (void)m5_pocket_bridge_dispatch_request(command.text,
                                              strlen(command.text));
      break;
    case 'i':
      motion.active = command.mode != 'o';
      memcpy(motion.from, command.a0, sizeof(motion.from));
      memcpy(motion.to, command.mode == 'r' ? command.a1 : command.a0,
             sizeof(motion.to));
      motion.step = 0;
      motion.steps = command.mode == 'r' ? command.frames : 0;
      motion.frames = command.mode == 'r' ? 0 : command.frames;
      break;
    case 's':
      /* One screenshot at a time: a request during one is dropped. */
      if (shot.state == SHOT_IDLE)
        shot.state = SHOT_REQUESTED;
      break;
    default:
      break;
    }
  }
}

void m5_pocket_profile_motion(float *ax, float *ay, float *az) {
  if (!commands)
    return;
  take_commands();
  if (!motion.active)
    return;
  const float t = motion.step < motion.steps
                      ? (float)motion.step / (float)motion.steps
                      : 1.0f;
  if (motion.step < motion.steps)
    motion.step++;
  float *const out[3] = {ax, ay, az};
  for (int i = 0; i < 3; i++)
    if (out[i])
      *out[i] = motion.from[i] + (motion.to[i] - motion.from[i]) * t;
  if (motion.frames && --motion.frames == 0)
    motion.active = false;
}

void m5_pocket_profile_input(uint32_t *buttons, bool *down, float *x,
                             float *y) {
  if (!commands)
    return;
  take_commands();
  if (script.down && script.steps) {
    if (script.step > script.steps) {
      script.down = false;
      script.steps = 0;
    } else {
      const float t = (float)script.step / (float)script.steps;
      script.x = script.x0 + (script.x1 - script.x0) * t;
      script.y = script.y0 + (script.y1 - script.y0) * t;
      script.step++;
    }
  }
  if (script.down) {
    *down = true;
    *x = script.x;
    *y = script.y;
  }
  *buttons |= script.buttons;
  if (script.buttons && script.button_frames && --script.button_frames == 0)
    script.buttons = 0;
}

uint32_t m5_pocket_profile_buttons(void) { return script.buttons; }

/* ------------------------------ screenshot ------------------------------- */

/* Ticks a screenshot waits for a whole frame before it reports an error. */
#define SHOT_TICKS 60
/* Bytes per base64 line: 76 characters. */
#define SHOT_LINE_BYTES 57

/* The port the frame is written to. With the UART as the primary console
 * (the StopWatch) stdout writes every byte to UART0 as well, at
 * CONFIG_ESP_CONSOLE_UART_BAUDRATE (115200 baud: about 50 s for a 466 x 466
 * frame); the USB Serial/JTAG secondary console has its own VFS path. */
static int shot_port(void) {
#if CONFIG_ESP_CONSOLE_SECONDARY_USB_SERIAL_JTAG
  static int port = -1;
  if (port < 0)
    port = open("/dev/usj", O_WRONLY);
  if (port >= 0)
    return port;
#endif
  return STDOUT_FILENO;
}

static void shot_write(int port, const char *text, size_t length) {
  while (length) {
    const ssize_t n = write(port, text, length);
    if (n <= 0)
      return; /* no host on the port */
    text += n;
    length -= (size_t)n;
  }
}

static size_t base64(char *out, const uint8_t *in, size_t length) {
  static const char ALPHABET[] =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  size_t n = 0;
  for (size_t i = 0; i < length; i += 3) {
    const uint32_t value = (uint32_t)in[i] << 16 |
                           (i + 1 < length ? (uint32_t)in[i + 1] << 8 : 0) |
                           (i + 2 < length ? (uint32_t)in[i + 2] : 0);
    out[n++] = ALPHABET[value >> 18 & 63];
    out[n++] = ALPHABET[value >> 12 & 63];
    out[n++] = i + 1 < length ? ALPHABET[value >> 6 & 63] : '=';
    out[n++] = i + 2 < length ? ALPHABET[value & 63] : '=';
  }
  return n;
}

static void shot_end(const char *error) {
  if (error) {
    char line[96];
    const int n = snprintf(line, sizeof(line), "m5_prof: S error %s\n", error);
    flockfile(stdout);
    fflush(stdout);
    shot_write(shot_port(), line, (size_t)n);
    funlockfile(stdout);
  }
  heap_caps_free(shot.pixels);
  shot.pixels = NULL;
  shot.surface = NULL;
  shot.state = SHOT_IDLE;
}

/* Allocate the copy for the display's size; the next frame is captured. */
static void shot_arm(const m5_pocket_app *app) {
  pocket_display_descriptor display = {.struct_size = sizeof(display)};
  if (app->devices.display->descriptor(app->devices.display_context,
                                       &display) != POCKET_STATUS_OK ||
      display.pixel_format != POCKET_PIXEL_FORMAT_RGB565 || !display.width ||
      !display.height || display.width > SIZE_MAX / 2 / display.height) {
    shot_end("display is not RGB565");
    return;
  }
  const size_t bytes = (size_t)display.width * display.height * 2;
  shot.pixels = heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (!shot.pixels)
    shot.pixels = heap_caps_malloc(bytes, MALLOC_CAP_8BIT);
  if (!shot.pixels) {
    shot_end("no memory for the frame");
    return;
  }
  shot.width = display.width;
  shot.height = display.height;
  shot.ticks = 0;
  shot.state = SHOT_ARMED;
}

/* A frame to capture from its first region: the copy starts over. */
static void shot_start(void) {
  shot.state = SHOT_CAPTURING;
  shot.copied = shot.pending = 0;
  shot.surface = NULL;
}

uint64_t m5_pocket_profile_shot_generation(void) {
  /* Capturing at a new frame: the previous one did not reach the display
   * whole (a failed present), or a deferred renderer flushes it later. Both
   * get another full repaint. */
  if (shot.state == SHOT_ARMED || shot.state == SHOT_CAPTURING) {
    shot.repaints++;
    shot_start();
  }
  return shot.repaints;
}

void m5_pocket_profile_shot_target(const pocket_target *target) {
  /* A display without frame identities repaints every frame whole. */
  if (shot.state == SHOT_ARMED)
    shot_start();
  if (shot.state != SHOT_CAPTURING)
    return;
  const pocket_surface *surface =
      target->struct_size >= sizeof(*target) &&
              target->kind == POCKET_TARGET_CPU_VISIBLE
          ? target->surface
          : NULL;
  shot.surface = surface && surface->struct_size >= sizeof(*surface) &&
                         surface->pixels && surface->region &&
                         surface->region->struct_size >= sizeof(pocket_rect) &&
                         surface->pixel_format == POCKET_PIXEL_FORMAT_RGB565
                     ? surface
                     : NULL;
}

/* Whether `inner` lies inside `outer`. */
static bool inside(const pocket_rect *inner, const pocket_rect *outer) {
  return inner->x >= outer->x && inner->y >= outer->y &&
         inner->width <= outer->width && inner->height <= outer->height &&
         inner->x - outer->x <= outer->width - inner->width &&
         inner->y - outer->y <= outer->height - inner->height;
}

void m5_pocket_profile_shot_flush(const pocket_rect *regions, size_t count) {
  shot.pending = 0;
  if (shot.state != SHOT_CAPTURING || !shot.surface || !regions)
    return;
  const pocket_surface *surface = shot.surface;
  const pocket_rect frame = {
      .struct_size = sizeof(frame), .width = shot.width, .height = shot.height};
  const pocket_rect *r = regions;
  /* A region the copy cannot take is left out: the frame stays short of
   * whole and the next frame repaints it. */
  for (size_t i = 0; i < count && r->struct_size >= sizeof(*r); i++) {
    if (r->width && r->height && inside(r, &frame) &&
        inside(r, surface->region)) {
      const size_t row = (size_t)r->width * 2;
      const size_t first =
          (size_t)(r->y - surface->region->y) * surface->stride_bytes +
          (size_t)(r->x - surface->region->x) * 2;
      if (row <= surface->stride_bytes &&
          first + (size_t)(r->height - 1) * surface->stride_bytes + row <=
              surface->byte_length) {
        for (uint32_t y = 0; y < r->height; y++)
          memcpy(shot.pixels + ((size_t)(r->y + y) * shot.width + r->x) * 2,
                 surface->pixels + first + (size_t)y * surface->stride_bytes,
                 row);
        shot.pending += (size_t)r->width * r->height;
      }
    }
    r = (const pocket_rect *)((const uint8_t *)r + r->struct_size);
  }
}

void m5_pocket_profile_shot_flushed(int32_t status) {
  if (shot.state != SHOT_CAPTURING)
    return;
  /* The regions of one frame are disjoint: their areas add up to the
   * frame's once every pixel has been copied. */
  if (status == POCKET_STATUS_OK)
    shot.copied += shot.pending;
  shot.pending = 0;
  if (shot.copied == (size_t)shot.width * shot.height)
    shot.state = SHOT_CAPTURED;
}

/* Blocks the app task for the transfer: 434312 bytes of a 466 x 466 frame
 * are 7620 lines. Other tasks' stdout writes wait on the stdout lock until
 * the end line, so their log lines do not fall inside the block. */
static void shot_dump(void) {
  const int64_t started = esp_timer_get_time();
  const size_t bytes = (size_t)shot.width * shot.height * 2;
  const uint32_t crc = esp_rom_crc32_le(0, shot.pixels, (uint32_t)bytes);
  const int port = shot_port();
  char line[SHOT_LINE_BYTES / 3 * 4 + 2];
  flockfile(stdout);
  fflush(stdout);
  char header[80];
  int n = snprintf(header, sizeof(header),
                   "m5_prof: S begin %" PRIu32 " %" PRIu32 " rgb565le %u\n",
                   shot.width, shot.height, (unsigned)bytes);
  shot_write(port, header, (size_t)n);
  uint32_t lines = 0;
  for (size_t at = 0; at < bytes; at += SHOT_LINE_BYTES) {
    const size_t chunk =
        bytes - at < SHOT_LINE_BYTES ? bytes - at : SHOT_LINE_BYTES;
    size_t length = base64(line, shot.pixels + at, chunk);
    line[length++] = '\n';
    shot_write(port, line, length);
    /* The port's write polls its FIFO: let the idle task of this core run. */
    if (++lines % 64 == 0)
      vTaskDelay(1);
  }
  n = snprintf(header, sizeof(header), "m5_prof: S end %08" PRIx32 "\n", crc);
  shot_write(port, header, (size_t)n);
  funlockfile(stdout);
  m5_pocket_profile_note("shot %" PRIu32 "x%" PRIu32 " %" PRIu32
                         " lines %" PRIu32 " ms",
                         shot.width, shot.height, lines,
                         (uint32_t)((esp_timer_get_time() - started) / 1000));
}

void m5_pocket_profile_after_tick(const m5_pocket_app *app) {
  switch (shot.state) {
  case SHOT_REQUESTED:
    shot_arm(app);
    break;
  case SHOT_ARMED:
  case SHOT_CAPTURING:
    if (++shot.ticks >= SHOT_TICKS)
      shot_end("no whole frame presented");
    break;
  case SHOT_CAPTURED:
    shot_dump();
    shot_end(NULL);
    break;
  default:
    break;
  }
}

/* ------------------------------- sampler --------------------------------- */

typedef struct {
  uint32_t pc, ra;
  uint32_t stage;
} sample;

static struct {
  gptimer_handle_t timer;
  TaskHandle_t app_task;
  sample *samples;
  volatile uint32_t count, other, dropped;
  volatile bool capturing;
} sampler;

static bool on_sample(gptimer_handle_t timer,
                      const gptimer_alarm_event_data_t *event, void *context) {
  (void)timer;
  (void)event;
  (void)context;
  if (!sampler.capturing)
    return false;
  const TaskHandle_t task = xTaskGetCurrentTaskHandle();
  if (task != sampler.app_task) {
    sampler.other++;
    return false;
  }
  const uint32_t n = sampler.count;
  if (n >= SAMPLE_CAPACITY) {
    sampler.dropped++;
    return false;
  }
  /* pxTopOfStack, the first TCB member, is the frame saved at the entry of
   * the outermost interrupt on this core. */
#if CONFIG_IDF_TARGET_ARCH_XTENSA
  const XtExcFrame *frame = *(const XtExcFrame *const *)task;
  /* The top two bits of a windowed return address hold the call size. */
  sampler.samples[n] =
      (sample){.pc = (uint32_t)frame->pc,
               .ra = ((uint32_t)frame->a0 & 0x3fffffffu) | 0x40000000u,
               .stage = m5_pocket_profile_current()};
#else
  const RvExcFrame *frame = *(const RvExcFrame *const *)task;
  sampler.samples[n] = (sample){.pc = (uint32_t)frame->mepc,
                                .ra = (uint32_t)frame->ra,
                                .stage = m5_pocket_profile_current()};
#endif
  sampler.count = n + 1;
  return false;
}

void m5_pocket_profile_sampler_attach(void) {
  /* On the app task: the timer interrupt is allocated on this core. */
  sampler.app_task = xTaskGetCurrentTaskHandle();
  const gptimer_config_t config = {
      .clk_src = GPTIMER_CLK_SRC_DEFAULT,
      .direction = GPTIMER_COUNT_UP,
      .resolution_hz = 1000000,
  };
  const gptimer_alarm_config_t alarm = {
      .alarm_count = SAMPLE_PERIOD_US,
      .reload_count = 0,
      .flags.auto_reload_on_alarm = true,
  };
  const gptimer_event_callbacks_t callbacks = {.on_alarm = on_sample};
  if (gptimer_new_timer(&config, &sampler.timer) != ESP_OK ||
      gptimer_set_alarm_action(sampler.timer, &alarm) != ESP_OK ||
      gptimer_register_event_callbacks(sampler.timer, &callbacks, NULL) !=
          ESP_OK ||
      gptimer_enable(sampler.timer) != ESP_OK) {
    ESP_LOGE(TAG, "no sampler timer");
    sampler.timer = NULL;
  }
}

static int compare_samples(const void *left, const void *right) {
  const sample *a = left, *b = right;
  if (a->stage != b->stage)
    return a->stage < b->stage ? -1 : 1;
  if (a->pc != b->pc)
    return a->pc < b->pc ? -1 : 1;
  if (a->ra != b->ra)
    return a->ra < b->ra ? -1 : 1;
  return 0;
}

/* Tick count at which the running capture ends; 0 while idle. */
static TickType_t capture_end;

static void capture_begin(uint32_t ms) {
  if (capture_end)
    return;
  if (!sampler.timer) {
    ESP_LOGE(TAG, "no sampler timer");
    return;
  }
  if (!sampler.samples)
    sampler.samples = heap_caps_malloc(SAMPLE_CAPACITY * sizeof(sample),
                                       MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (!sampler.samples)
    sampler.samples = heap_caps_malloc(SAMPLE_CAPACITY * sizeof(sample),
                                       MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  if (!sampler.samples) {
    ESP_LOGE(TAG, "no sample memory");
    return;
  }
  sampler.count = sampler.other = sampler.dropped = 0;
  sampler.capturing = true;
  gptimer_start(sampler.timer);
  capture_end = xTaskGetTickCount() + pdMS_TO_TICKS(ms);
  if (!capture_end)
    capture_end = 1;
}

static void capture_finish(void) {
  capture_end = 0;
  sampler.capturing = false;
  gptimer_stop(sampler.timer);
  const uint32_t count = sampler.count;
  qsort(sampler.samples, count, sizeof(sample), compare_samples);
  printf("m5_prof: C begin samples=%" PRIu32 " other=%" PRIu32
         " dropped=%" PRIu32 " period_us=%d\n",
         count, sampler.other, sampler.dropped, SAMPLE_PERIOD_US);
  for (uint32_t i = 0; i < count;) {
    uint32_t j = i + 1;
    while (j < count &&
           compare_samples(&sampler.samples[i], &sampler.samples[j]) == 0)
      j++;
    printf("Z %" PRIu32 " %08" PRIx32 " %08" PRIx32 " %" PRIu32 "\n",
           sampler.samples[i].stage, sampler.samples[i].pc,
           sampler.samples[i].ra, j - i);
    i = j;
  }
  printf("m5_prof: C end\n");
}

/* ------------------------------- console --------------------------------- */

static void run_line(char *line) {
  input_command command = {.kind = line[0]};
  float a = 0, b = 0, c = 0, d = 0;
  unsigned n = 0, mask = 0;
  switch (line[0]) {
  case 't':
    if (sscanf(line + 1, "%f %f", &a, &b) != 2)
      return;
    command.x0 = a;
    command.y0 = b;
    break;
  case 'u':
    break;
  case 'p':
    n = 3;
    if (sscanf(line + 1, "%f %f %u", &a, &b, &n) < 2)
      return;
    command.x0 = command.x1 = a;
    command.y0 = command.y1 = b;
    command.frames = n;
    break;
  case 'w':
    if (sscanf(line + 1, "%f %f %f %f %u", &a, &b, &c, &d, &n) != 5)
      return;
    command.x0 = a;
    command.y0 = b;
    command.x1 = c;
    command.y1 = d;
    command.frames = n;
    break;
  case 'k':
    if (sscanf(line + 1, "%x %u", &mask, &n) < 1)
      return;
    command.buttons = mask;
    command.frames = n;
    break;
  case 'r': {
    const char *text = line + 1;
    while (*text == ' ')
      text++;
    if (!*text)
      return;
    strlcpy(command.text, text, sizeof(command.text));
    break;
  }
  case 'i': {
    const char *args = line + 1;
    while (*args == ' ')
      args++;
    float *const a0 = command.a0, *const a1 = command.a1;
    if (strncmp(args, "off", 3) == 0) {
      command.mode = 'o';
    } else if (strncmp(args, "ramp", 4) == 0) {
      command.mode = 'r';
      if (sscanf(args + 4, "%f %f %f %f %f %f %u", &a0[0], &a0[1], &a0[2],
                 &a1[0], &a1[1], &a1[2], &n) != 7)
        return;
    } else {
      command.mode = 'h';
      if (sscanf(args, "%f %f %f %u", &a0[0], &a0[1], &a0[2], &n) < 3)
        return;
    }
    command.frames = n;
    break;
  }
  case 's':
    break;
  case 'c':
    if (sscanf(line + 1, "%u", &n) == 1 && n)
      capture_begin(n);
    return;
  default:
    return;
  }
  (void)xQueueSend(commands, &command, pdMS_TO_TICKS(100));
}

/* The receive FIFO is polled: the USB Serial/JTAG driver component links a
 * connection monitor into every build that includes it, with or without
 * the profiler, and that monitor does not start under QEMU. */
static void console(void *argument) {
  (void)argument;
  static char line[96];
  size_t length = 0;
  for (;;) {
    /* Lines keep arriving during a capture: the script drives the input
     * the capture measures. */
    if (capture_end && (int32_t)(xTaskGetTickCount() - capture_end) >= 0)
      capture_finish();
    uint8_t bytes[32];
    const uint32_t count = usb_serial_jtag_ll_read_rxfifo(bytes, sizeof(bytes));
    if (count == 0) {
      vTaskDelay(pdMS_TO_TICKS(10));
      continue;
    }
    for (uint32_t i = 0; i < count; i++) {
      const uint8_t byte = bytes[i];
      if (byte == '\n' || byte == '\r') {
        line[length] = 0;
        if (length)
          run_line(line);
        length = 0;
      } else if (length < sizeof(line) - 1) {
        line[length++] = (char)byte;
      }
    }
  }
}

void m5_pocket_profile_tools_start(void) {
  commands = xQueueCreate(8, sizeof(input_command));
  if (!commands)
    return;
  if (xTaskCreatePinnedToCore(console, "m5_prof_in", 4096, NULL, 2, NULL, 0) !=
      pdPASS)
    ESP_LOGE(TAG, "no console task");
}

#endif
