// Dev only, a dev server with no Supabase: the games' mock board (src/jocs/ranking/mock.js) with Pop's points, hits and level.
import { rankingMock } from '../../ranking/mock.js';

export const { me, board, player, publish, keep, pending, forget } = rankingMock({
  scoreOf: run => run.points,
  extra: i => ({ hits: 120 - (i % 100), level: i % 3 }),
  mine: run => ({ hits: run.hits, level: run.level }),
  named: async () => (await import('./settings.js')).mockNamed(),
});
