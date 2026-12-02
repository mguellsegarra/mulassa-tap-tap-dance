// Dev only, a dev server with no Supabase: the games' mock board (src/jocs/ranking/mock.js) in Lane's metres.
import { rankingMock } from '../../ranking/mock.js';

export const { me, board, player, publish, keep, pending, forget } = rankingMock({
  scoreOf: run => run.metres, step: 12,
  named: async () => (await import('./settings.js')).mockNamed(),
});
