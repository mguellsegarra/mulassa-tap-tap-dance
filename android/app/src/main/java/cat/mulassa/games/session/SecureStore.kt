package cat.mulassa.games.session

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.IOException
import java.security.KeyStore
import java.security.GeneralSecurityException
import java.security.ProviderException
import java.security.UnrecoverableKeyException
import javax.crypto.BadPaddingException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal interface SecureStore {
    fun replaceLostKey()
    fun read(name: String): String?
    fun write(name: String, value: String?)
}

internal class LostKey(cause: Throwable? = null) : IOException("Session key lost", cause)

internal class Unrecoverable(cause: Throwable? = null) : Exception("Unreadable session storage", cause)

internal class KeystoreSecureStore(context: Context) : SecureStore {
    private val prefs = context.getSharedPreferences("mulassa-session", Context.MODE_PRIVATE)
    private val keys by lazy { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } }
    private val alias = "mulassa-session"

    private fun existingKey() = keys.getKey(alias, null) as SecretKey?

    private fun newKey(): SecretKey {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build())
        return generator.generateKey()
    }

    override fun read(name: String): String? {
        try {
            val encoded = prefs.getString(name, null) ?: return null
            val bytes = Base64.decode(encoded, Base64.NO_WRAP)
            if (bytes.size < 28) throw Unrecoverable()
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, existingKey() ?: throw Unrecoverable(),
                GCMParameterSpec(128, bytes, 0, 12))
            cipher.updateAAD(name.toByteArray())
            return cipher.doFinal(bytes, 12, bytes.size - 12).decodeToString()
        } catch (e: BadPaddingException) {
            throw Unrecoverable(e)
        } catch (e: GeneralSecurityException) {
            readFailure(e)
        } catch (e: ProviderException) {
            readFailure(e)
        } catch (e: ClassCastException) {
            throw Unrecoverable(e)
        } catch (e: IllegalArgumentException) {
            throw Unrecoverable(e)
        }
    }

    private fun Exception.isKeyLoss() = generateSequence<Throwable>(this) { it.cause }.any {
        it is UnrecoverableKeyException || it is KeyPermanentlyInvalidatedException
    }

    private fun readFailure(cause: Exception): Nothing {
        if (cause.isKeyLoss()) throw Unrecoverable(cause)
        throw IOException("Could not read session storage", cause)
    }

    override fun replaceLostKey() {
        try { keys.deleteEntry(alias) }
        catch (e: GeneralSecurityException) { throw IOException("Could not remove lost session key", e) }
        catch (e: ProviderException) { throw IOException("Could not remove lost session key", e) }
    }

    private fun encrypt(name: String, value: String, key: SecretKey): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(name.toByteArray())
        return Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray()), Base64.NO_WRAP)
    }

    private fun writeFailure(cause: Exception): Nothing {
        if (cause.isKeyLoss()) throw LostKey(cause)
        throw IOException("Could not encrypt session storage", cause)
    }

    override fun write(name: String, value: String?) {
        val edit = prefs.edit()
        if (value == null) {
            edit.remove(name)
        } else {
            val encoded = try {
                encrypt(name, value, existingKey() ?: newKey())
            } catch (e: GeneralSecurityException) {
                writeFailure(e)
            } catch (e: ProviderException) {
                writeFailure(e)
            }
            edit.putString(name, encoded)
        }
        if (!edit.commit()) throw IOException("Could not persist session storage")
    }
}
