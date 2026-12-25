/* Exact Tic Tac Toe minimax plus a compact trainable policy network. */
#define BOARD_MASK 511
#define INPUTS 9
#define HIDDEN 8
#define OUTPUTS 9
#define W1_OFFSET 0
#define B1_OFFSET (HIDDEN * INPUTS)
#define W2_OFFSET (B1_OFFSET + HIDDEN)
#define B2_OFFSET (W2_OFFSET + OUTPUTS * HIDDEN)
#define WEIGHT_COUNT (B2_OFFSET + OUTPUTS)

static const unsigned short wins[8] = {7, 56, 448, 73, 146, 292, 273, 84};
static float weights[WEIGHT_COUNT];
static unsigned int rng_state = 0x6d2b79f5u;

static int winner(unsigned short x, unsigned short o) {
  int i;
  for (i = 0; i < 8; ++i) {
    if ((x & wins[i]) == wins[i]) return 1;
    if ((o & wins[i]) == wins[i]) return -1;
  }
  return 0;
}

static int search(unsigned short x, unsigned short o, int ai_is_x, int turn, int depth) {
  int result = winner(x, o);
  unsigned short occupied = (unsigned short)(x | o);
  int maximizing = (turn == (ai_is_x ? 1 : -1));
  int i, best = maximizing ? -100 : 100;
  if (result) return ((result == 1) == (ai_is_x != 0)) ? 10 - depth : depth - 10;
  if (occupied == BOARD_MASK) return 0;
  for (i = 0; i < 9; ++i) {
    unsigned short bit = (unsigned short)(1u << i);
    int score;
    if (occupied & bit) continue;
    if (turn == 1) score = search((unsigned short)(x | bit), o, ai_is_x, -1, depth + 1);
    else score = search(x, (unsigned short)(o | bit), ai_is_x, 1, depth + 1);
    if (maximizing ? score > best : score < best) best = score;
  }
  return best;
}

/* Returns the exact best empty cell for the requested side, or -1. */
__attribute__((visibility("default")))
int best_move(int xmask, int omask, int ai_is_x) {
  unsigned short x = (unsigned short)(xmask & BOARD_MASK);
  unsigned short o = (unsigned short)(omask & BOARD_MASK);
  unsigned short occupied = (unsigned short)(x | o);
  int i, result = winner(x, o), best_index = -1, best_score = -100;
  if (result || occupied == BOARD_MASK) return -1;
  for (i = 0; i < 9; ++i) {
    unsigned short bit = (unsigned short)(1u << i);
    int score;
    if (occupied & bit) continue;
    if (ai_is_x) score = search((unsigned short)(x | bit), o, 1, -1, 1);
    else score = search(x, (unsigned short)(o | bit), 0, 1, 1);
    if (best_index < 0 || score > best_score) {
      best_score = score;
      best_index = i;
    }
  }
  return best_index;
}

static float fast_tanh(float x) {
  float x2;
  if (x > 3.0f) return 0.995f;
  if (x < -3.0f) return -0.995f;
  x2 = x * x;
  return x * (27.0f + x2) / (27.0f + 9.0f * x2);
}

static unsigned int next_random(void) {
  unsigned int x = rng_state;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng_state = x ? x : 0x6d2b79f5u;
  return rng_state;
}

static float random_weight(float scale) {
  unsigned int value = next_random() & 0xffffu;
  return (((float)value / 32767.5f) - 1.0f) * scale;
}

__attribute__((visibility("default")))
int nn_weight_count(void) { return WEIGHT_COUNT; }

__attribute__((visibility("default")))
void nn_init(int seed) {
  int i;
  rng_state = (unsigned int)seed;
  if (!rng_state) rng_state = 0x6d2b79f5u;
  for (i = 0; i < HIDDEN * INPUTS; ++i) weights[W1_OFFSET + i] = random_weight(0.22f);
  for (i = 0; i < HIDDEN; ++i) weights[B1_OFFSET + i] = random_weight(0.08f);
  for (i = 0; i < OUTPUTS * HIDDEN; ++i) weights[W2_OFFSET + i] = random_weight(0.22f);
  for (i = 0; i < OUTPUTS; ++i) weights[B2_OFFSET + i] = 0.0f;
}

__attribute__((visibility("default")))
float nn_get_weight(int index) {
  if (index < 0 || index >= WEIGHT_COUNT) return 0.0f;
  return weights[index];
}

__attribute__((visibility("default")))
void nn_set_weight(int index, float value) {
  if (index >= 0 && index < WEIGHT_COUNT) weights[index] = value;
}

static void encode_board(int xmask, int omask, int model_is_x, float input[INPUTS], int *occupied_out) {
  unsigned short x = (unsigned short)(xmask & BOARD_MASK);
  unsigned short o = (unsigned short)(omask & BOARD_MASK);
  unsigned short model = model_is_x ? x : o;
  unsigned short occupied = (unsigned short)(x | o);
  int i;
  for (i = 0; i < INPUTS; ++i) {
    unsigned short bit = (unsigned short)(1u << i);
    input[i] = (model & bit) ? 1.0f : ((occupied & bit) ? -1.0f : 0.0f);
  }
  *occupied_out = (int)occupied;
}

static void forward(const float input[INPUTS], float hidden[HIDDEN], float output[OUTPUTS]) {
  int i, j;
  for (i = 0; i < HIDDEN; ++i) {
    float value = weights[B1_OFFSET + i];
    for (j = 0; j < INPUTS; ++j) value += weights[W1_OFFSET + i * INPUTS + j] * input[j];
    hidden[i] = fast_tanh(value);
  }
  for (i = 0; i < OUTPUTS; ++i) {
    float value = weights[B2_OFFSET + i];
    for (j = 0; j < HIDDEN; ++j) value += weights[W2_OFFSET + i * HIDDEN + j] * hidden[j];
    output[i] = fast_tanh(value);
  }
}

__attribute__((visibility("default")))
int nn_predict(int xmask, int omask, int model_is_x) {
  float input[INPUTS], hidden[HIDDEN], output[OUTPUTS];
  int occupied, i, best = -1;
  float best_value = -2.0f;
  encode_board(xmask, omask, model_is_x, input, &occupied);
  forward(input, hidden, output);
  for (i = 0; i < OUTPUTS; ++i) {
    if ((occupied & (1 << i)) == 0 && (best < 0 || output[i] > best_value)) {
      best = i;
      best_value = output[i];
    }
  }
  return best;
}

/* One supervised policy update using an exact-engine target move. */
__attribute__((visibility("default")))
void nn_train_position(int xmask, int omask, int model_is_x, int target_move) {
  float input[INPUTS], hidden[HIDDEN], output[OUTPUTS];
  float output_delta[OUTPUTS], hidden_delta[HIDDEN];
  int occupied, epoch, i, j;
  if (target_move < 0 || target_move >= OUTPUTS) return;
  encode_board(xmask, omask, model_is_x, input, &occupied);
  if (occupied & (1 << target_move)) return;
  for (epoch = 0; epoch < 2; ++epoch) {
    forward(input, hidden, output);
    for (i = 0; i < OUTPUTS; ++i) {
      float target = (i == target_move) ? 1.0f : -1.0f;
      output_delta[i] = (output[i] - target) * (1.0f - output[i] * output[i]);
    }
    for (j = 0; j < HIDDEN; ++j) {
      float total = 0.0f;
      for (i = 0; i < OUTPUTS; ++i) total += output_delta[i] * weights[W2_OFFSET + i * HIDDEN + j];
      hidden_delta[j] = total * (1.0f - hidden[j] * hidden[j]);
    }
    for (i = 0; i < OUTPUTS; ++i) {
      for (j = 0; j < HIDDEN; ++j) weights[W2_OFFSET + i * HIDDEN + j] -= 0.14f * output_delta[i] * hidden[j];
      weights[B2_OFFSET + i] -= 0.14f * output_delta[i];
    }
    for (j = 0; j < HIDDEN; ++j) {
      for (i = 0; i < INPUTS; ++i) weights[W1_OFFSET + j * INPUTS + i] -= 0.08f * hidden_delta[j] * input[i];
      weights[B1_OFFSET + j] -= 0.08f * hidden_delta[j];
    }
  }
}
