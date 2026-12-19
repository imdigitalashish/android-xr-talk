package com.systemsofashish.perception

import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.xr.runtime.manifest.HEAD_TRACKING
import androidx.xr.runtime.manifest.SCENE_UNDERSTANDING_COARSE
import androidx.xr.runtime.manifest.SCENE_UNDERSTANDING_FINE

enum class Topic(@param:StringRes val title: Int, val example: String) {
    ANCHOR(R.string.anchor, "Keep chai on the table as the view moves"),
    PLANE(R.string.plane, "A flat patch grows as more of it is seen"),
    RAY(R.string.ray, "One ray can hit both the table and the floor"),
    MESH(R.string.mesh, "Connect sampled points into triangles"),
    DEPTH(R.string.depth, "The nearest surface wins"),
    BOUNDS(R.string.bounds, "An enclosing box can include empty space"),
    MARKER(R.string.marker, "Decode the wedding link from a rotating test image"),
    PERSISTENCE(R.string.persistence, "A saved position can outlive this screen");

    val permissions: List<String>
        get() = when (this) {
            MESH -> emptyList()
            DEPTH -> listOf(SCENE_UNDERSTANDING_FINE)
            ANCHOR, RAY, PERSISTENCE -> listOf(SCENE_UNDERSTANDING_COARSE, HEAD_TRACKING)
            else -> listOf(SCENE_UNDERSTANDING_COARSE)
        }
}

class PerceptionActivity : ComponentActivity() {
    private var status by mutableStateOf("")
    private val live by lazy { XrLive(this) { status = it } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val initial = Topic.entries.firstOrNull { it.name == intent.getStringExtra("topic") } ?: Topic.PLANE
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Color(0xffffc65b), onPrimary = Color(0xff13242c),
                background = Color(0xff07191f), onBackground = Color(0xfffcf4e2)
            )) {
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    Guide(initial)
                }
            }
        }
    }

    @Composable
    private fun Guide(initial: Topic) {
        var topic by rememberSaveable { mutableStateOf(initial) }
        var device by rememberSaveable { mutableStateOf(false) }
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().padding(14.dp)) {
            val wide = maxWidth >= 690.dp
            val tabSize = if (maxWidth >= 850.dp) 15.sp else 13.sp
            val available = maxHeight.coerceAtLeast(if (wide) 416.dp else 522.dp)
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
                Column(Modifier.height(available),verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically,modifier = Modifier.fillMaxWidth()) {
                        Text("XR Field Guide",fontSize = 21.sp,fontWeight = FontWeight.Bold,modifier = Modifier.weight(1f))
                        TextButton(onClick = { device = !device }) {
                            Text(if (device) "Show sample" else "Try device XR")
                        }
                    }
                    Topic.entries.chunked(if (wide) 8 else 4).forEach { items ->
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            for (item in items) {
                                val active = topic == item
                                Button(
                                    onClick = { topic = item; device = false },
                                    modifier = Modifier.weight(1f).height(44.dp),
                                    contentPadding = PaddingValues(horizontal = 1.dp),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = if (active) Color(0xffffc65b) else Color(0xff1d373d),
                                        contentColor = if (active) Color(0xff13242c) else Color.White
                                    )
                                ) { Text(stringResource(item.title),fontSize = tabSize) }
                            }
                        }
                    }
                    if (device) key(topic) { Device(topic) } else {
                        Text(if (topic == Topic.MARKER) "SAMPLE IMAGE  /  ZXing QR decoder" else
                            "REHEARSAL  /  simulated geometry", color = Color(0xff7ee6c8),fontSize = 14.sp)
                        Text(topic.example,fontSize = 19.sp)
                        Box(Modifier.weight(1f)) { Rehearsal(topic) }
                    }
                }
            }
        }
    }

    @Composable
    private fun Device(topic: Topic) {
        val xr = packageManager.hasSystemFeature("android.software.xr.api.spatial")
        val missing = remember(topic) {
            topic.permissions.filter {
                try {
                    packageManager.getPermissionInfo(it,0)
                    false
                } catch (_: PackageManager.NameNotFoundException) { true }
            }
        }
        Text("DEVICE  /  ARCore for Jetpack XR", color = Color(0xffffc65b))
        when {
            topic == Topic.MESH -> Text("Scene mesh extraction is not in this Jetpack XR API. Use the triangle example in Show sample.")
            !xr -> Text("This demo needs an immersive Android XR runtime. Choose Show sample to rehearse.")
            missing.isNotEmpty() -> Text("This runtime does not expose ${missing.joinToString { it.substringAfterLast('.') }}. No sensor data. Choose Show sample.")
            else -> {
                fun granted() = topic.permissions.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
                var allowed by remember { mutableStateOf(granted()) }
                var denied by remember { mutableStateOf(false) }
                val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
                    allowed = granted()
                    denied = !allowed
                }
                LaunchedEffect(topic,allowed) {
                    if (allowed) {
                        repeatOnLifecycle(Lifecycle.State.RESUMED) {
                            if (!granted()) allowed = false else {
                                status = "Starting XR session…"
                                live.observe(topic)
                            }
                        }
                    }
                }
                if (!allowed) {
                    if (denied) Text("Permission denied. Enable it in Settings or choose Show sample.")
                    Button(onClick = { launcher.launch(topic.permissions.toTypedArray()) }) { Text("Allow scene access") }
                } else {
                    Text(status,fontSize = 20.sp)
                }
                if (topic == Topic.PERSISTENCE && allowed) {
                    var action by remember { mutableStateOf("") }
                    LaunchedEffect(action) {
                        when (action) {
                            "save" -> live.save()
                            "load" -> live.load()
                        }
                        action = ""
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(enabled = action.isEmpty(), onClick = { action = "save" }) { Text("Save XR anchor") }
                        Button(enabled = action.isEmpty(), onClick = { action = "load" }) { Text("Load XR anchor") }
                    }
                }
            }
        }
    }
}
