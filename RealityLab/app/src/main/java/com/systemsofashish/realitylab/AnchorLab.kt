package com.systemsofashish.realitylab

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.cos
import kotlin.math.round
import kotlin.math.sin

private val field = Color(0xFF10232D)
private val ink = Color(0xFFF1F5EC)
private val muted = Color(0xFFB5C6CB)
private val accent = Color(0xFFFFB454)
private val slate = Color(0xFF1B3542)

@Composable
fun LabWindow(model: AnchorModel, update: (AnchorModel) -> Unit, expand: @Composable () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize().background(field).safeDrawingPadding()) {
        if (maxWidth >= 750.dp) {
            Row(Modifier.fillMaxSize()) {
                LabViewport(model, Modifier.weight(1f), expand) { update(AnchorModel()) }
                LabControls(model, Modifier.width(340.dp), update)
            }
        } else {
            val plotHeight = maxWidth.coerceIn(290.dp, 460.dp)
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                LabViewport(model, Modifier.height(plotHeight), expand) {
                    update(AnchorModel())
                }
                LabControls(model, Modifier.fillMaxWidth(), update)
            }
        }
    }
}

@Composable
fun LabViewport(
    model: AnchorModel,
    modifier: Modifier,
    expand: @Composable () -> Unit = {},
    reset: () -> Unit
) {
    var orbit by remember { mutableFloatStateOf(-0.42f) }
    Column(modifier.fillMaxSize().background(field).padding(horizontal = 20.dp, vertical = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.experiment), fontWeight = FontWeight.Bold, fontSize = 26.sp, color = ink)
                Text(stringResource(R.string.simulation), color = accent, fontSize = 14.sp)
            }
            CompositionLocalProvider(LocalContentColor provides ink) { expand() }
            TextButton(onClick = { orbit = -0.42f; reset() }) {
                Text(stringResource(R.string.reset), color = ink)
            }
        }
        val description = stringResource(
            R.string.diagram, stringResource(if (model.shared) R.string.grouped else R.string.separate),
            stringResource(R.string.cm, model.centreOffsetCm), stringResource(R.string.cm, model.shapeErrorCm)
        )
        Canvas(Modifier.weight(1f).fillMaxWidth().semantics { contentDescription = description }
            .pointerInput(Unit) {
                detectHorizontalDragGestures { change, delta ->
                    change.consume()
                    orbit += delta * 4f / size.width.coerceAtLeast(1)
                }
            }) {
            val scale = minOf(size.width / 2.55f, size.height / 1.93f)
            val c = cos(orbit)
            val s = sin(orbit)
            fun project(p: PointXZ, elevation: Float = 0f): Offset {
                val x = p.x.toFloat()
                val z = p.z.toFloat()
                return center + Offset(x * c - z * s, (x * s + z * c) * .66f - elevation) * scale
            }
            fun polygon(points: List<Offset>) = Path().apply {
                moveTo(points.first().x, points.first().y)
                points.drop(1).forEach { lineTo(it.x, it.y) }
                close()
            }
            val corners = listOf(PointXZ(-.18, -.18), PointXZ(.18, -.18), PointXZ(.18, .18), PointXZ(-.18, .18))
            fun plate(p: PointXZ, angle: Double, y: Float) = corners.map {
                project(PointXZ(p.x + it.x, p.z + it.z).rotateAbout(p, angle), y)
            }
            for (i in -9..9) {
                val colour = if (i == 0) muted.copy(alpha = .38f) else muted.copy(alpha = .14f)
                val x = i * .15
                drawLine(colour, project(PointXZ(x, -1.35)), project(PointXZ(x, 1.35)))
                drawLine(colour, project(PointXZ(-1.35, x)), project(PointXZ(1.35, x)))
            }
            AnchorModel.reference.forEach {
                drawPath(polygon(plate(it, 0.0, 0f)), muted, style = Stroke(1.dp.toPx()))
            }
            val orange = Color(0xFFEC9843)
            model.centres.sortedBy { project(it).y }.forEach { p ->
                val base = plate(p, model.angle, 0f)
                val top = plate(p, model.angle, .055f)
                for (i in 0..3) {
                    val j = (i + 1) % 4
                    drawPath(polygon(listOf(base[i], base[j], top[j], top[i])), Color(0xFF346675))
                }
                drawPath(polygon(top), Color(0xFF589BAD).copy(alpha = .77f))
                drawPath(polygon(top), Color(0xFFB9E9EB), style = Stroke(1.dp.toPx()))
            }
            // Keep the remote pivot visible even when it lies outside the array's viewport.
            val pivot = project(model.pivot, .055f)
            val delta = pivot - center
            val fraction = minOf(1f, (size.width * .46f) / kotlin.math.abs(delta.x),
                (size.height * .44f) / kotlin.math.abs(delta.y))
            val marker = center + delta * fraction
            if (model.shared) {
                model.centres.forEach { drawLine(accent.copy(alpha = .48f), marker, project(it, .055f), 1.dp.toPx()) }
            }
            val pins = if (model.shared) listOf(marker) else model.centres.map { project(it, .055f) }
            pins.forEach {
                drawCircle(field, 7.dp.toPx(), it)
                drawCircle(accent, 4.dp.toPx(), it)
            }
            if (model.shared && fraction < 1f) {
                val dir = delta / delta.getDistance()
                val side = Offset(-dir.y, dir.x) * 5.dp.toPx()
                val tip = marker + dir * 11.dp.toPx()
                drawPath(polygon(listOf(tip, marker + side, marker - side)), orange)
            }
        }
        Text(stringResource(R.string.units), color = ink, fontSize = 15.sp)
        Text(stringResource(R.string.legend), color = muted, fontSize = 12.sp)
    }
}

@Composable
fun LabControls(model: AnchorModel, modifier: Modifier, update: (AnchorModel) -> Unit) {
    BoxWithConstraints(modifier.fillMaxWidth().background(slate)) {
        val scrollModifier = if (maxHeight == Dp.Infinity) Modifier else {
            Modifier.verticalScroll(rememberScrollState())
        }
        Column(
            Modifier.fillMaxWidth().then(scrollModifier).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(stringResource(R.string.question), color = ink, fontSize = 21.sp, fontWeight = FontWeight.Medium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(false, true).forEach { grouped ->
                    val selected = grouped == model.shared
                    Button(
                        onClick = { update(model.copy(shared = grouped)) },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                        contentPadding = PaddingValues(horizontal = 6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (selected) ink else field,
                            contentColor = if (selected) field else ink
                        )
                    ) {
                        Text(stringResource(if (grouped) R.string.grouped else R.string.separate))
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Metric(R.string.deformation, model.shapeErrorCm)
                Metric(R.string.miss, model.centreOffsetCm)
            }
            HorizontalDivider(color = muted.copy(alpha = .32f))
            Adjust(R.string.yaw, stringResource(R.string.degrees, model.degrees), model.degrees, 0f..5f) {
                update(model.copy(degrees = it))
            }
            if (model.shared) {
                Adjust(R.string.distance, stringResource(R.string.metres, model.radius), model.radius, 0f..5f) {
                    update(model.copy(radius = it))
                }
            } else {
                Adjust(R.string.spread, stringResource(R.string.cm, model.shiftCm), model.shiftCm, 0f..12f) {
                    update(model.copy(shiftCm = it))
                }
            }
            CorrectionButton(applied = model.applied) {
                update(model.copy(applied = !model.applied))
            }
            Text(stringResource(when {
                !model.applied -> R.string.rest
                model.shared -> R.string.shared
                else -> R.string.independent
            }), color = ink, fontSize = 15.sp, lineHeight = 21.sp)
            TextButton(onClick = { update(AnchorModel(shared = true, applied = true, radius = 5f)) }) {
                Text(stringResource(R.string.five_m), color = accent)
            }
        }
    }
}

@Composable
private fun Metric(label: Int, value: Double) {
    Column {
        Text(stringResource(label), color = muted, fontSize = 14.sp)
        Text(stringResource(R.string.cm, value), color = ink, fontSize = 20.sp, fontFamily = FontFamily.Monospace)
    }
}

@Composable
private fun Adjust(label: Int, readout: String, value: Float, range: ClosedFloatingPointRange<Float>, change: (Float) -> Unit) {
    val title = stringResource(label)
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = ink, modifier = Modifier.weight(1f))
            Text(readout, color = accent, fontFamily = FontFamily.Monospace)
        }
        Slider(value, { change(round(it * 10f) / 10f) }, valueRange = range,
            modifier = Modifier.semantics { contentDescription = title },
            colors = SliderDefaults.colors(thumbColor = accent, activeTrackColor = accent, inactiveTrackColor = muted))
    }
}
