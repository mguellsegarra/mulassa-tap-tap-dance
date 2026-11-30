package cat.mulassa.games.launcher

import cat.mulassa.games.session.AccountState
import cat.mulassa.games.session.Snapshot
import kotlinx.serialization.json.*

internal fun accountEvent(current: String?, previous: String?, generation: Int, gone: String? = null) = buildJsonObject {
    put("type", if (gone == null) "changed" else "gone")
    put("userId", gone ?: current)
    put("prevUserId", previous)
    put("generation", generation)
}

// Only changed notifications follow the generation cursor. Gone entries belong to the
// durable owner and replay on resume or listener attachment until the page acknowledges them.
internal class AccountEvents(private var previous: String?, private var seen: Int) {
    fun deliver(state: AccountState, listening: Boolean, updateDocument: (Snapshot?) -> Unit,
                emit: (JsonObject, Boolean) -> Unit) {
        val current = state.snapshot?.userId
        if (listening) for (id in state.gone) emit(accountEvent(current, previous, state.generation, id), false)
        if (seen == state.generation) return
        updateDocument(state.snapshot)
        if (previous !in state.gone || current != null) emit(accountEvent(current, previous, state.generation), true)
        previous = current
        seen = state.generation
    }
}
