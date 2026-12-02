// Mulassa Lane's all-time board (docs/jocs/lane-ranking.md): the games' board service (src/jocs/ranking/service.js) on Lane's
// RPCs and lane-score, a kept run measured by its metres. Loaded only when needed.
import { rankingService } from '../../ranking/service.js';

export const { me, board, player, publish, keep, pending, forget } = rankingService('lane', run => run.metres);
