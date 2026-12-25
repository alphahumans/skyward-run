/* Tiny, exact minimax engine. Board cells use bit 0 through bit 8. */
static const unsigned short wins[8] = {
  7, 56, 448, 73, 146, 292, 273, 84
};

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
  if (result) return ((result == 1) == ai_is_x) ? 10 - depth : depth - 10;
  if (occupied == 511) return 0;
  for (i = 0; i < 9; ++i) {
    unsigned short bit = (unsigned short)(1u << i);
    int score;
    if (occupied & bit) continue;
    if (turn == 1) score = search((unsigned short)(x | bit), o, ai_is_x, -1, depth + 1);
    else score = search(x, (unsigned short)(o | bit), ai_is_x, 1, depth + 1);
    if (maximizing) { if (score > best) best = score; }
    else { if (score < best) best = score; }
  }
  return best;
}

/* Returns the optimal empty cell index, or -1 for a full/terminal board. */
__attribute__((visibility("default")))
int best_move(int xmask, int omask, int ai_is_x) {
  unsigned short x = (unsigned short)(xmask & 511);
  unsigned short o = (unsigned short)(omask & 511);
  unsigned short occupied = (unsigned short)(x | o);
  int i, best_move_index = -1, best_score = -100;
  if (winner(x, o) || occupied == 511) return -1;
  for (i = 0; i < 9; ++i) {
    unsigned short bit = (unsigned short)(1u << i);
    int score;
    if (occupied & bit) continue;
    if (ai_is_x) score = search((unsigned short)(x | bit), o, ai_is_x, -1, 1);
    else score = search(x, (unsigned short)(o | bit), ai_is_x, 1, 1);
    if (best_move_index < 0 || score > best_score) {
      best_score = score;
      best_move_index = i;
    }
  }
  return best_move_index;
}
