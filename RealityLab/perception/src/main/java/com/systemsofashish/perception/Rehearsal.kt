package com.systemsofashish.perception

import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.*

private val ivory = Color(0xfffcf4e2)
private val gold = Color(0xffffc65b)
private val mint = Color(0xff7ee6c8)
private val coral = Color(0xffff9183)
private val paper = Color(0xff10252c)
private val grey = Color(0xff698892)

private fun DrawScope.label(text: String, x: Float, y: Float, color: Color = ivory) {
    drawContext.canvas.nativeCanvas.drawText(text, x, y, Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 24f
        this.color = color.toArgb()
        textAlign = Paint.Align.CENTER
    })
}

private fun DrawScope.line(a: Offset, b: Offset, color: Color = ivory, width: Float = 3f) =
    drawLine(color, a, b, width)

private fun DrawScope.cup(x: Float, y: Float, color: Color = gold) {
    drawCircle(color, 14f, Offset(x + 26f, y - 26f), style = Stroke(6f))
    drawRoundRect(color, Offset(x - 27, y - 50), Size(54f, 50f), androidx.compose.ui.geometry.CornerRadius(8f))
    drawOval(ivory, Offset(x - 27, y - 56), Size(54f, 14f))
    drawOval(Color(0xff854021), Offset(x - 22, y - 54), Size(44f, 10f))
    drawOval(color, Offset(x - 44, y - 4), Size(88f, 9f))
}

private fun DrawScope.planeView(step: Float) {
    val r = 60 + 235 * step
    val h = 18 + 58 * step
    val path = Path().apply {
        moveTo(385 - r, 149 + h)
        lineTo(385 + r, 149 + h)
        lineTo(385 + .7f * r, 149 - h)
        lineTo(385 - .7f * r, 149 - h)
        close()
    }
    drawPath(path, mint.copy(alpha = .14f))
    drawPath(path, mint, style = Stroke(4f))
    for (i in 0..58) {
        val v = ((i * 37) % 61) / 61f
        val u = ((i * 19) % 67) / 67f
        drawCircle(ivory, 3.5f, Offset(385 + (u * 2 - 1) * r * (.70f + v * .3f), 149 + h * (2 * v - 1)))
    }
    label("Estimated boundary", 385f, 48f, mint)
    cup(385f,151f)
    label("Observed patch  ·  not the whole table", 380f, 266f)
}

private fun DrawScope.rayView(direction: Point, hits: List<Hit>) {
    fun screen(p: Point) = Offset(365 + p.x * 217, 236 - p.y * 124)
    val origin = screen(eye)
    val end = screen(Point(eye.x + direction.x * eye.y, 0f))
    line(Offset(30f,236f), Offset(730f,236f),grey,5f)
    line(screen(Point(table.left,table.height)),screen(Point(table.right,table.height)),mint,8f)
    label("Table", 378f, 177f, mint)
    label("Floor", 380f, 270f)
    line(origin,end,grey)
    drawCircle(ivory, 11f, origin)
    label("Eye", 93f, 47f)
    hits.firstOrNull()?.let { line(origin,screen(it.point),gold,5f) }
    hits.forEachIndexed { i,hit ->
        val pt=screen(hit.point)
        drawCircle(if(i==0) gold else ivory,10f,pt)
        label("Hit ${i+1}",pt.x+23,pt.y-20)
    }
}

private fun DrawScope.meshView(detail: Float) {
    val n = 3 + (detail * 8).roundToInt()
    val points = List(n * n) { i ->
        val u = (i % n).toFloat() / (n - 1)
        val v = (i / n).toFloat() / (n - 1)
        Offset(77 + u * 450 + v * 135, 78 + v * 105 - 55 * sin(u * PI).toFloat() * cos(v * PI).toFloat())
    }
    val faces = triangles(n,n)
    for ((a,b,c) in faces) {
        line(points[a],points[b],mint,2f)
        line(points[b],points[c],grey,2f)
        line(points[c],points[a],mint,2f)
    }
    for(p in points) drawCircle(gold,3.4f,p)
    label("${points.size} vertices  ·  ${faces.size} triangles",380f,277f)
}

private fun DrawScope.depthView(value: Float) {
    val book = .5f + 2f*value
    val cupDepth = 1.5f
    val hidden = isOccluded(book,cupDepth)
    fun cover() {
        drawRect(mint,Offset(372f,82f),Size(92f,132f))
        line(Offset(384f,86f),Offset(384f,211f),paper,3f)
    }
    if (!hidden) cover()
    cup(360f,185f)
    if (hidden) cover()
    label("Book  %.2f m".format(book),180f,42f,mint)
    label("Virtual chai  1.50 m",547f,42f,gold)
    label(if (hidden) "Book hides the cup" else "Cup in front of the book",380f,260f)
}

private fun DrawScope.boundsView(value: Float) {
    val corners = rotatedCorners(value * PI.toFloat() / 2)
    val (low,high) = axisAlignedBounds(corners)
    fun project(p: Point) = Offset(380f+p.x*112,143f+p.y*112)
    val path = Path().apply {
        corners.forEachIndexed { i,v ->
            val p=project(v)
            if(i==0) moveTo(p.x,p.y) else lineTo(p.x,p.y)
        }
        close()
    }
    drawPath(path, mint.copy(alpha=.28f))
    drawPath(path,mint,style=Stroke(4f))
    drawRect(gold,project(low),Size((high.x-low.x)*112,(high.y-low.y)*112),style=Stroke(3f))
    label("Top view",116f,95f)
    label("Laptop",116f,134f,mint)
    label("Bounds",116f,172f,gold)
    label("%.2f wide".format(high.x-low.x),635f,137f,gold)
    label("%.2f deep".format(high.y-low.y),635f,174f,gold)
}

private fun DrawScope.anchorView(value: Float) {
    val shift = 180*(value-.5f)
    val spot = 380f-shift
    line(Offset(165f-shift,184f),Offset(595f-shift,184f),mint,8f)
    drawCircle(gold,9f,Offset(spot,184f))
    cup(spot,178f)
    label("Attached to table",spot,78f,gold)
    line(Offset(380f,192f),Offset(380f,227f),coral)
    label("Display centre",380f,260f,coral)
}

@Composable
fun Rehearsal(topic: Topic) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("sample-only", 0) }
    var value by rememberSaveable(topic) { mutableFloatStateOf(if (topic == Topic.MARKER) 0f else .42f) }
    var saved by remember { mutableStateOf(prefs.contains("offset")) }
    var notice by remember { mutableStateOf("") }
    val angle = (value * 90).roundToInt()
    val direction = Point(.2f + value * 1.63f, -1f)
    val hits = if (topic == Topic.RAY) trace(eye, direction, listOf(floor, table)) else emptyList()
    val prompt = when(topic) {
        Topic.PLANE -> "Expand the observed patch"
        Topic.RAY -> "Nearest hit: ${hits.firstOrNull()?.surface?.name ?: "none"}  ·  drag to aim"
        Topic.ANCHOR -> "Move the viewpoint sideways"
        Topic.MESH -> "Increase the sampling density"
        Topic.DEPTH -> "Move the book from near to far"
        Topic.BOUNDS -> "Rotate the laptop  ·  $angle°"
        Topic.MARKER -> "Turn the QR  ·  $angle°  ·  same URL, different corners"
        Topic.PERSISTENCE -> "Save a sample offset, move it, then load"
    }
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.weight(1f).fillMaxWidth().background(paper), contentAlignment = Alignment.Center) {
            if (topic == Topic.MARKER) {
                MarkerSample(context.resources,angle)
            } else Canvas(Modifier.fillMaxSize()) {
                val k = min(size.width/760,size.height/300)
                withTransform({
                    translate((size.width-760*k)/2,(size.height-300*k)/2)
                    scale(k,k,Offset.Zero)
                }) {
                    when(topic) {
                        Topic.PLANE -> planeView(value)
                        Topic.RAY -> rayView(direction,hits)
                        Topic.ANCHOR -> anchorView(value)
                        Topic.MESH -> meshView(value)
                        Topic.DEPTH -> depthView(value)
                        Topic.BOUNDS -> boundsView(value)
                        Topic.PERSISTENCE -> {
                            line(Offset(88f,185f),Offset(672f,185f),mint,8f)
                            cup(130+value*500,179f)
                            label(notice.ifEmpty { "Sample storage only · not an XR anchor" },380f,246f)
                        }
                        Topic.MARKER -> error("Marker uses a bitmap")
                    }
                }
            }
        }
        Text(prompt,Modifier.padding(top=6.dp),color=ivory,fontSize=17.sp)
        Row(verticalAlignment=Alignment.CenterVertically) {
            Slider(value,{ value=it;notice="" },Modifier.weight(1f))
            if (topic == Topic.PERSISTENCE) {
                TextButton(onClick = {
                    prefs.edit().putFloat("offset",value).apply()
                    saved=true
                    notice="Saved local offset"
                }) { Text("Save") }
                TextButton(enabled=saved,onClick = {
                    value=prefs.getFloat("offset",0f)
                    notice="Restored local offset"
                }) { Text("Load") }
            }
        }
    }
}
