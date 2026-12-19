package com.systemsofashish.perception

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.content.res.Resources
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import com.google.zxing.BinaryBitmap
import com.google.zxing.NotFoundException
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.ChecksumException
import com.google.zxing.FormatException
import com.google.zxing.Result
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private data class Scan(val image: Bitmap, val description: String)

private fun decode(frame: Bitmap): Result? {
    val pixels = IntArray(frame.width * frame.height)
    frame.getPixels(pixels, 0, frame.width, 0, 0, frame.width, frame.height)
    val luminance = RGBLuminanceSource(frame.width, frame.height, pixels)
    return try {
        QRCodeReader().decode(BinaryBitmap(HybridBinarizer(luminance)))
    } catch (e: NotFoundException) {
        null
    } catch (e: ChecksumException) {
        null
    } catch (e: FormatException) {
        null
    }
}

private fun scanSample(source: Bitmap, degrees: Int): Scan {
    val frame = Bitmap.createBitmap(430, 360, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(frame)
    canvas.drawColor(Color.WHITE)
    canvas.save()
    canvas.rotate(degrees.toFloat(), 215f, 180f)
    canvas.drawBitmap(source, null, Rect(95, 60, 335, 300), null)
    canvas.restore()
    val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 18f }
    var result = decode(frame)
    canvas.save()
    if (result == null) {
        // A diagonal finder pattern can defeat a scanline search. Retry the same pixels at 45°.
        val rotated = Bitmap.createBitmap(frame.width, frame.height, Bitmap.Config.ARGB_8888)
        Canvas(rotated).apply {
            drawColor(Color.WHITE)
            rotate(45f, 215f, 180f)
            drawBitmap(frame, 0f, 0f, Paint(Paint.FILTER_BITMAP_FLAG))
        }
        result = decode(rotated)
        canvas.rotate(-45f, 215f, 180f)
    }
    if (result != null) {
        ink.color = Color.rgb(214, 46, 87)
        ink.style = Paint.Style.STROKE
        ink.strokeWidth = 4f
        for (point in result.resultPoints.take(3)) canvas.drawCircle(point.x, point.y, 24f, ink)
    }
    canvas.restore()
    ink.style = Paint.Style.FILL
    ink.color = Color.BLACK
    ink.textAlign = Paint.Align.CENTER
    canvas.drawText(result?.text?.removePrefix("https://") ?: "No QR found. Turn the sample.", 215f, 349f, ink)
    return Scan(frame, result?.let { "QR at $degrees degrees: ${it.text}" } ?: "No QR found")
}

@Composable
fun MarkerSample(resources: Resources, degrees: Int) {
    val qr = remember(resources) {
        BitmapFactory.decodeResource(resources, R.drawable.wedding_qr, BitmapFactory.Options().apply { inSampleSize = 2 })
    }
    val frame by produceState<Scan?>(null, qr, degrees) {
        value = withContext(Dispatchers.Default) { scanSample(qr, degrees) }
    }
    frame?.let { Image(it.image.asImageBitmap(), it.description, Modifier.fillMaxSize()) }
}
