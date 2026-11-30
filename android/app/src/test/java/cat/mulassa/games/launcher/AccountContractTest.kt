package cat.mulassa.games.launcher

import cat.mulassa.games.R
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import org.junit.Assert.*
import org.junit.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.*

class AccountContractTest {
    @Test fun aliasesFollowWebRules() {
        for ((typed, saved) in mapOf("  A\u0300nec " to "Ànec", "- Pau -" to "Pau", "Coŀla" to "Col·la",
            "La\u200Bia" to "Laia", "Pol•lo" to "Pol·lo", "a__b—c" to "a_b-c", "l`Avi" to "l’Avi",
            "Maricarmen" to "Maricarmen", "Hércules" to "Hércules", "Nazira" to "Nazira",
            "123456789012345A" to "123456789012345A")) {
            val name = normalizedAlias(typed)
            assertEquals(typed, saved, name)
            assertNull(typed, aliasProblem(name))
        }
        for ((message, names) in mapOf(
            R.string.services_alias_length to listOf("Ma", "1234567890123456A"),
            R.string.services_alias_letters to listOf("123"),
            R.string.services_alias_spaces to listOf("Laia\u00a0Puig"),
            R.string.services_alias_chars to listOf("Pa·u", "A😃", "Маrc", "Marc! Pau"),
            R.string.services_alias_blocked to listOf("AàÀa", "Adm1n", "c-u-l", "MarcCul", "Pau1488", "disputaputa")
        )) for (typed in names) assertEquals(typed, message, aliasProblem(normalizedAlias(typed)))
    }

    @Test fun disabledProfileUsesLegacyContentEvenDuringPreparation() {
        val active = mock(GameAccount::class.java)
        for (ready in listOf(false, true)) for (account in listOf(null, active)) {
            assertFalse(showsNativeProfile(false, ready, account))
        }
        assertFalse(showsNativeProfile(true, true, null))
        assertTrue(showsNativeProfile(true, false, null))
        assertTrue(showsNativeProfile(true, true, active))
    }

    @Test fun openAccountResolvesOnDismissAndSwitchOffSkipsPresentation() {
        for (active in listOf(true, false)) for (completed in listOf(false, true)) {
            val call = mock(PluginCall::class.java)
            val account = if (active) mock(GameAccount::class.java) else null
            `when`(call.getString("what")).thenReturn("recover")
            var dismiss: ((Boolean) -> Unit)? = null
            openAccountSheet(call, account) { opened, what, close ->
                assertSame(account, opened)
                assertEquals("recover", what)
                dismiss = close
            }
            if (active) {
                verify(call, never()).resolve(any(JSObject::class.java))
                requireNotNull(dismiss)(completed)
            } else assertNull(dismiss)
            val reply = ArgumentCaptor.forClass(JSObject::class.java)
            verify(call).resolve(reply.capture())
            assertEquals(active && completed, reply.value.getBoolean("completed"))
        }
    }
}
