package com.jojaden.ourmoney

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException

/**
 * 앱 전용 저장소의 작은 글 파일. 쓰다가 앱이 죽어도 앞의 내용이 남게 통째로 바꿔 쓴다(AtomicFile).
 * 백업·기기 이전에서 빠진다 (AndroidManifest 의 allowBackup=false, data_extraction_rules).
 */
class PrivateFile(private val name: String) {
    private fun file(context: Context) = AtomicFile(File(context.filesDir, name))

    /** 없거나 읽지 못하면 null */
    fun read(context: Context): String? = try {
        file(context).readFully().decodeToString()
    } catch (_: IOException) {
        null
    }

    fun write(context: Context, text: String) {
        val f = file(context)
        val out = f.startWrite()
        try {
            out.write(text.toByteArray())
            f.finishWrite(out)
        } catch (e: IOException) {
            f.failWrite(out)
            throw e
        }
    }

    fun delete(context: Context) = file(context).delete()
}
