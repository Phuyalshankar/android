package io.dolphin.runtime.hardware

import android.annotation.SuppressLint
import android.content.Context
import android.provider.ContactsContract
import android.util.Log

/**
 * 👤 DolphinContacts
 *
 * Read and search device contacts.
 * Required permission: READ_CONTACTS
 */
object DolphinContacts {
    private const val TAG = "DolphinContacts"

    private val PROJECTION = arrayOf(
        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
        ContactsContract.CommonDataKinds.Phone.NUMBER,
        ContactsContract.CommonDataKinds.Phone.PHOTO_URI,
        ContactsContract.CommonDataKinds.Phone.CONTACT_ID
    )

    @SuppressLint("Range")
    fun getContacts(ctx: Context): List<Map<String, String>> {
        val list = mutableListOf<Map<String, String>>()
        try {
            val cursor = ctx.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                PROJECTION,
                null, null,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
            )

            cursor?.use {
                val nameIdx  = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx   = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val photoIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.PHOTO_URI)
                val idIdx    = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID)

                while (it.moveToNext()) {
                    val name  = if (nameIdx  >= 0) it.getString(nameIdx)  ?: "" else ""
                    val phone = if (numIdx   >= 0) it.getString(numIdx)   ?: "" else ""
                    val photo = if (photoIdx >= 0) it.getString(photoIdx) ?: "" else ""
                    val id    = if (idIdx    >= 0) it.getString(idIdx)    ?: "" else ""

                    list.add(mapOf("name" to name, "phone" to phone, "photo" to photo, "id" to id))
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to read contacts — check READ_CONTACTS permission", e)
        }
        return list
    }

    /**
     * Search contacts by name or phone number.
     */
    @SuppressLint("Range")
    fun searchContacts(ctx: Context, query: String): List<Map<String, String>> {
        val list = mutableListOf<Map<String, String>>()
        if (query.isBlank()) return list

        try {
            val selection = "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ? OR " +
                            "${ContactsContract.CommonDataKinds.Phone.NUMBER} LIKE ?"
            val args = arrayOf("%$query%", "%$query%")

            val cursor = ctx.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                PROJECTION,
                selection, args,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
            )

            cursor?.use {
                val nameIdx  = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx   = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val photoIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.PHOTO_URI)
                val idIdx    = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID)

                while (it.moveToNext()) {
                    val name  = if (nameIdx  >= 0) it.getString(nameIdx)  ?: "" else ""
                    val phone = if (numIdx   >= 0) it.getString(numIdx)   ?: "" else ""
                    val photo = if (photoIdx >= 0) it.getString(photoIdx) ?: "" else ""
                    val id    = if (idIdx    >= 0) it.getString(idIdx)    ?: "" else ""

                    list.add(mapOf("name" to name, "phone" to phone, "photo" to photo, "id" to id))
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to search contacts", e)
        }
        return list
    }

    /**
     * Get a single contact by ID.
     */
    @SuppressLint("Range")
    fun getContactById(ctx: Context, contactId: String): Map<String, String>? {
        return try {
            val selection = "${ContactsContract.CommonDataKinds.Phone.CONTACT_ID} = ?"
            val cursor = ctx.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                PROJECTION,
                selection, arrayOf(contactId), null
            )

            cursor?.use {
                if (it.moveToFirst()) {
                    val nameIdx  = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                    val numIdx   = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                    val photoIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.PHOTO_URI)

                    mapOf(
                        "name"  to (if (nameIdx  >= 0) it.getString(nameIdx)  ?: "" else ""),
                        "phone" to (if (numIdx   >= 0) it.getString(numIdx)   ?: "" else ""),
                        "photo" to (if (photoIdx >= 0) it.getString(photoIdx) ?: "" else ""),
                        "id"    to contactId
                    )
                } else null
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get contact by ID: $contactId", e)
            null
        }
    }
}
