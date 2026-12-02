// Mulassa Pop's all-time board (docs/jocs/pop-ranking.md): the games' board service (src/jocs/ranking/service.js) on Pop's
// RPCs and pop-score, a kept run measured by its points. Loaded only when needed.
import { rankingService } from '../../ranking/service.js';

export const { me, board, player, publish, keep, pending, forget } = rankingService('pop', run => run.points);
