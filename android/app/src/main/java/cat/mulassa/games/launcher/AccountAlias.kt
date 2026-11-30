package cat.mulassa.games.launcher

import cat.mulassa.games.R
import java.text.Normalizer

// Native counterpart of src/services/alias-rules.js. Use the existing generic refusal for
// reserved names, repeated letters and blocked terms until the native copy has their own keys.
private const val letters = "A-Za-zÀ-ÖØ-öø-ÿŒœ"
private const val separators = "_’'\\-"
private val whitespace = Regex("[\\t-\\r \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000]+")
private val invisible = Regex("[\\u0000-\\u001F\\u007F-\\u009F\\u00AD\\u061C\\u180E\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\u2066-\\u206F\\uFE00-\\uFE0F\\uFEFF\\x{E0000}-\\x{E007F}\\x{E0100}-\\x{E01EF}]")

internal fun normalizedAlias(raw: String): String = Normalizer.normalize(raw, Normalizer.Form.NFC)
    .replace(whitespace, " ").replace(invisible, "")
    .replace("ŀ", "l·").replace("Ŀ", "L·")
    .replace(Regex("[‐-―−]"), "-").replace(Regex("[‘ʼ´`]"), "’")
    .replace(Regex("([lL])[.•‧⋅·]+(?=[lL])"), "$1·")
    .trim { it in " _-’'·" }
    .replace(Regex("[$separators]+")) { it.value.first().toString() }

private val extras = mapOf('ø' to "o", 'æ' to "ae", 'œ' to "oe", 'ß' to "ss", 'ð' to "d", 'þ' to "th")
private fun fold(text: String) = Normalizer.normalize(text.lowercase(), Normalizer.Form.NFD)
    .replace(Regex("\\p{M}|·"), "").replace(Regex("[øæœßðþ]")) { extras.getValue(it.value.single()) }

internal fun aliasProblem(alias: String): Int? = when {
    !Regex("^[ $letters${separators}0-9·]*$").matches(alias) -> R.string.services_alias_chars
    ' ' in alias -> R.string.services_alias_spaces
    '·' in alias.replace(Regex("([lL])·(?=[lL])"), "$1") -> R.string.services_alias_chars
    alias.length !in 3..16 -> R.string.services_alias_length
    !Regex("[$letters]").containsMatchIn(alias) -> R.string.services_alias_letters
    Regex("(.)\\1{3,}").containsMatchIn(fold(alias)) || refusedTerm(alias) -> R.string.services_alias_blocked
    else -> null
}

// Repeated letters in the dictionary are minimum counts. Allowlisted words protect only
// the matching span ("disputa" is fine, but "disputaputa" has another match outside it).
private fun patterns(words: String) = words.split(Regex("\\s+")).map { term ->
    Regex(term.replace(Regex("(.)\\1*")) { run -> "${run.value.first()}{${run.value.length},}" })
}
private val severe = patterns("nazi hitler heil kkk fuhrer fuehrer waffenss gestapo auschwitz holocaust whitepower whitepride 1488 nigger nigga negrata faggot maricon marica bujarra tortillera travelo sudaca xarnego charnego pedofil pedophil paedophil pederast violador violacio rapist incest zoofil zoophil")
private val substringTerms = patterns("puta puto merda mierda cabron malpari collon capullo gilipo imbecil idiota subnormal retrasad retarded mongolo mongolic bollera panchito cataluf follar joder cojon polla pendejo fuck bitch cunt shit whore slut porn admin moderador moderator ajuntament ayuntamiento oficial official supabase organitzador")
private val wordTerms = patterns("cul culo cony caca pedo verga pene penis zorra guarra mamon hdp fdp dick cock fag fck fuk cabro cabrons staff suport support soporte sistema system root null undefined")
private val allow = patterns("marc marta anna pere gemma montse gloria sergi bernat cugat cunit badminton pollastre pollancre pollenca disputa diputa computa reputa imputa amputa maricarmen maricruz yoshit hoshit scunthorpe nazim nazir ignazi ashkenazi sheila heilbronn therapist terapist trappist")

private val leet = mapOf('0' to "o", '3' to "e", '4' to "a", '5' to "s", '7' to "t", '8' to "b")

private fun refusedTerm(alias: String): Boolean {
    val words = alias.replace(Regex("([a-zß-öø-ÿœ])(?=[A-ZÀ-ÖØ-ÞŒ])"), "$1 ")
        .split(Regex("[ $separators]+")).map(::fold)
    for (one in listOf("i", "l", null)) {
        val tokens = words.map { word -> if (one == null) word else word.replace(Regex("[0-9]")) {
            val digit = it.value.single()
            if (digit == '1') one else leet[digit].orEmpty()
        } }.filter { it.isNotEmpty() }
        val compact = tokens.joinToString("")
        // Check every start, including overlapping matches, as the web's spans() does.
        val allowed = compact.indices.flatMap { start -> allow.mapNotNull { it.matchAt(compact, start)?.range } }
        val terms = if (one == null) severe else severe + substringTerms
        if (terms.any { term -> compact.indices.any { start ->
            val end = term.matchAt(compact, start)?.range?.last
            end != null && allowed.none { start in it && end in it }
        } }) return true
        if (one != null) {
            val spelled = tokens.joinToString(" ") { if (it.length == 1) it else "|" }
                .split('|').map { it.replace(" ", "") }
            if ((tokens + compact + spelled).any { word -> wordTerms.any { it.matches(word) } }) return true
        }
    }
    return false
}
