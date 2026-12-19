package com.systemsofashish.perception

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.activity.ComponentActivity
import androidx.xr.arcore.Anchor
import androidx.xr.arcore.AnchorCreateResourcesExhausted
import androidx.xr.arcore.AnchorCreateSuccess
import androidx.xr.arcore.AnchorCreateTrackingUnavailable
import androidx.xr.arcore.AnchorInvalidUuidException
import androidx.xr.arcore.AnchorNotAuthorizedException
import androidx.xr.arcore.AnchorRuntimeFailureException
import androidx.xr.arcore.Anchorable
import androidx.xr.arcore.ArDevice
import androidx.xr.arcore.AugmentedImage
import androidx.xr.arcore.AugmentedObject
import androidx.xr.arcore.Depth
import androidx.xr.arcore.Plane
import androidx.xr.arcore.QrCode
import androidx.xr.arcore.TrackingState
import androidx.xr.arcore.hitTest
import androidx.xr.runtime.AnchorPersistenceMode
import androidx.xr.runtime.AugmentedImageDatabase
import androidx.xr.runtime.AugmentedImageDatabaseEntryMode
import androidx.xr.runtime.AugmentedObjectCategory
import androidx.xr.runtime.Config
import androidx.xr.runtime.DepthEstimationMode
import androidx.xr.runtime.DeviceTrackingMode
import androidx.xr.runtime.PlaneTrackingMode
import androidx.xr.runtime.QrCodeTrackingMode
import androidx.xr.runtime.RenderingMode
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionConfigureCalibrationRequired
import androidx.xr.runtime.SessionConfigureLibraryNotLinked
import androidx.xr.runtime.SessionConfigureSuccess
import androidx.xr.runtime.SessionConfigureUnknownError
import androidx.xr.runtime.SessionCreateApkRequired
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.SessionCreateTimedOut
import androidx.xr.runtime.SessionCreateUnknownError
import androidx.xr.runtime.SessionCreateUnsupportedDevice
import androidx.xr.runtime.XrDevice
import androidx.xr.runtime.math.Ray
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

class XrLive(
    private val activity: ComponentActivity,
    private val report: (String) -> Unit,
) {
    private val sessionMutex = Mutex()
    private var session: Session? = null
    private var planes: StateFlow<Collection<Plane>>? = null
    private var objects: StateFlow<Collection<AugmentedObject>>? = null
    private var qrCodes: StateFlow<Collection<QrCode>>? = null
    private var images: StateFlow<Collection<AugmentedImage>>? = null
    private val invitation by lazy { invitationDatabase() }
    private var activeTopic: Topic? = null
    private var anchor: Anchor? = null
    private var observationGeneration = 0

    suspend fun observe(topic: Topic) {
        val generation = ++observationGeneration
        try {
            val liveSession = sessionOrReport() ?: return
            if (!configureFor(liveSession, topic)) return
            activeTopic = topic
            while (true) {
                sample(liveSession, topic)
                delay(250L)
            }
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (error: SecurityException) {
            report("XR permission required for $topic: ${error.message ?: "access was denied"}")
        } catch (error: UnsupportedOperationException) {
            report("$topic is not supported on this XR runtime: ${error.message ?: "unsupported feature"}")
        } catch (error: IllegalStateException) {
            report("XR feature for $topic is not available: ${error.message ?: "invalid session state"}")
        } catch (error: IllegalArgumentException) {
            report("Invalid configuration for $topic: ${error.message}")
        } finally {
            if (generation == observationGeneration) {
                val current = session
                val wasTracking = activeTopic != null
                anchor?.detach()
                anchor = null
                activeTopic = null
                if (wasTracking && current != null && !activity.isDestroyed) {
                    try {
                        if (current.configure(Config.Builder().build()) !is SessionConfigureSuccess) {
                            report("The XR runtime could not reset tracking. Restart XR Field Guide.")
                        }
                    } catch (error: IllegalStateException) {
                        android.util.Log.w("XrLive", "Cannot reset a stopped XR session", error)
                    } catch (error: SecurityException) {
                        android.util.Log.w("XrLive", "Permission changed while stopping tracking", error)
                    }
                }
            }
        }
    }

    suspend fun save() {
        if (activeTopic != Topic.PERSISTENCE) {
            report("Save is available on the Persistence page only.")
            return
        }
        val current = anchor
        if (current == null || current.state.value.trackingState != TrackingState.TRACKING) {
            report("No local anchor is ready to save. Look at a tracked surface first.")
            return
        }
        try {
            val uuid = current.persist()
            withContext(Dispatchers.IO) {
                activity
                    .getSharedPreferences(PREFERENCES, android.content.Context.MODE_PRIVATE)
                    .edit()
                    .putString(PERSISTED_ANCHOR, uuid.toString())
                    .apply()
            }
            report("Saved local anchor $uuid.")
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (error: IllegalStateException) {
            report("Anchor save failed: ${error.message}")
        } catch (error: SecurityException) {
            report("Anchor storage permission denied: ${error.message}")
        }
    }

    suspend fun load() {
        if (activeTopic != Topic.PERSISTENCE) {
            report("Load is available on the Persistence page only.")
            return
        }
        val liveSession = session ?: return report("XR session is not ready.")
        try {
            val value = withContext(Dispatchers.IO) {
                activity
                    .getSharedPreferences(PREFERENCES, android.content.Context.MODE_PRIVATE)
                    .getString(PERSISTED_ANCHOR, null)
            }
            if (value == null) {
                report("No saved local anchor UUID was found.")
                return
            }
            val uuid = UUID.fromString(value)
            when (val result = Anchor.load(liveSession, uuid)) {
                is AnchorCreateSuccess -> {
                    replaceAnchor(result.anchor)
                    report("Loaded local anchor $uuid.")
                }
                is AnchorCreateResourcesExhausted ->
                    report("Anchor load failed because XR anchor resources are exhausted.")
                is AnchorCreateTrackingUnavailable ->
                    report("Anchor load is waiting for tracking to become available.")
                else -> report("Anchor load did not return a usable anchor.")
            }
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (error: AnchorNotAuthorizedException) {
            report("Loading this anchor is not authorized.")
        } catch (error: AnchorRuntimeFailureException) {
            report("XR runtime failed to load the saved anchor: ${error.message}")
        } catch (error: AnchorInvalidUuidException) {
            report("The saved anchor is no longer available.")
        } catch (error: IllegalArgumentException) {
            report("Invalid saved anchor ID: ${error.message}")
        } catch (error: IllegalStateException) {
            report("Anchor load failed: ${error.message}")
        } catch (error: SecurityException) {
            report("Anchor storage permission denied: ${error.message}")
        }
    }

    private suspend fun sessionOrReport(): Session? =
        sessionMutex.withLock {
            session?.let { return@withLock it }
            val result = withContext(Dispatchers.IO) {
                Session.create(context = activity, coroutineContext = Dispatchers.Default)
            }
            when (result) {
                is SessionCreateSuccess -> result.session.also { session = it }
                is SessionCreateApkRequired -> {
                    report("XR runtime APK is missing or outdated: ${result.requiredApk}")
                    null
                }
                is SessionCreateUnsupportedDevice -> {
                    report("This device does not support the required XR perception runtime.")
                    null
                }
                is SessionCreateUnknownError -> {
                    report("XR session creation failed: ${result.errorMessage}")
                    null
                }
                is SessionCreateTimedOut -> {
                    report("XR session creation timed out.")
                    null
                }
                else -> {
                    report("XR session creation returned an unsupported result.")
                    null
                }
            }
        }

    private fun configureFor(session: Session, topic: Topic): Boolean {
        val builder = Config.Builder()
        when (topic) {
            Topic.ANCHOR,
            Topic.RAY -> {
                builder
                    .setPlaneTracking(PlaneTrackingMode.HORIZONTAL_AND_VERTICAL)
                    .setDeviceTracking(DeviceTrackingMode.SPATIAL)
            }
            Topic.PLANE ->
                builder.setPlaneTracking(PlaneTrackingMode.HORIZONTAL_AND_VERTICAL)
            Topic.DEPTH -> {
                val device = XrDevice.getCurrentDevice(activity)
                val mode = when {
                    device.isDepthEstimationModeSupported(DepthEstimationMode.SMOOTH_ONLY) ->
                        DepthEstimationMode.SMOOTH_ONLY
                    device.isDepthEstimationModeSupported(DepthEstimationMode.RAW_ONLY) ->
                        DepthEstimationMode.RAW_ONLY
                    else -> {
                        report("Depth is unsupported on this device.")
                        return false
                    }
                }
                builder.setDepthEstimation(mode)
            }
            Topic.BOUNDS ->
                builder.setAugmentedObjectCategories(
                    setOf(
                        AugmentedObjectCategory.KEYBOARD,
                        AugmentedObjectCategory.MOUSE,
                        AugmentedObjectCategory.LAPTOP,
                    )
                )
            Topic.MARKER -> {
                builder.setQrCodeTracking(QrCodeTrackingMode.STATIC)
                builder.setAugmentedImageDatabase(invitation)
            }
            Topic.MESH -> error("Mesh is handled before configuration.")
            Topic.PERSISTENCE ->
                builder
                    .setPlaneTracking(PlaneTrackingMode.HORIZONTAL_AND_VERTICAL)
                    .setDeviceTracking(DeviceTrackingMode.SPATIAL)
                    .setAnchorPersistence(AnchorPersistenceMode.LOCAL)
        }
        return when (val result = session.configure(builder.build())) {
            is SessionConfigureSuccess -> true
            is SessionConfigureLibraryNotLinked -> {
                report("XR feature needs a linked library: ${result.libraryName}")
                false
            }
            is SessionConfigureCalibrationRequired -> {
                report("XR feature needs device calibration: ${result.calibrationType}")
                false
            }
            is SessionConfigureUnknownError -> {
                report("XR configuration failed: ${result.errorMessage}")
                false
            }
            else -> {
                report("XR configuration returned an unsupported result.")
                false
            }
        }
    }

    private fun sample(session: Session, topic: Topic) {
        when (topic) {
            Topic.ANCHOR -> sampleAnchor(session)
            Topic.PLANE -> samplePlanes(session)
            Topic.RAY -> sampleRay(session)
            Topic.DEPTH -> sampleDepth(session)
            Topic.BOUNDS -> sampleBounds(session)
            Topic.MARKER -> sampleMarkers(session)
            Topic.PERSISTENCE -> samplePersistence(session)
            Topic.MESH -> Unit
        }
    }

    private fun samplePlanes(session: Session) {
        val tracked = planeFlow(session).value.filter {
            it.state.value.trackingState == TrackingState.TRACKING && it.state.value.subsumedBy == null
        }
        if (tracked.isEmpty()) {
            report("Planes: scanning for horizontal or vertical surfaces.")
            return
        }
        val summary = tracked.take(3).mapIndexed { index, plane ->
            val state = plane.state.value
            val metres = "${state.extents.width.format()} by ${state.extents.height.format()} m"
            "Plane ${index + 1}: ${state.label}, $metres, ${state.vertices.size} outline points"
        }
        report(summary.joinToString("; "))
    }

    private fun sampleRay(session: Session) {
        val device = ArDevice.getInstance(session).state.value
        if (device.trackingState != TrackingState.TRACKING) {
            report("Ray: waiting for device pose tracking.")
            return
        }
        val ray = Ray(device.devicePose.translation, device.devicePose.forward)
        val hit = hitTest(session, ray).firstOrNull()
        if (hit == null) {
            report("Ray from the headset points forward; no tracked surface is hit yet.")
        } else {
            report("Ray hit ${hit.trackable.javaClass.simpleName} at ${hit.distance.format()} m.")
        }
    }

    private fun sampleAnchor(session: Session) {
        val current = anchor
        if (current != null) {
            val state = current.state.value
            val position = state.pose.translation
            report(
                "Anchor at (${position.x.format()}, ${position.y.format()}, " +
                    "${position.z.format()}) m; ${state.trackingState}."
            )
            return
        }
        createAnchor(session, "Created anchor")
    }

    private fun samplePersistence(session: Session) {
        if (anchor == null) createAnchor(session, "Local anchor ready to persist")
    }

    private fun createAnchor(session: Session, prefix: String) {
        val device = ArDevice.getInstance(session).state.value
        if (device.trackingState != TrackingState.TRACKING) {
            report("$prefix: waiting for device pose tracking.")
            return
        }
        val hit = hitTest(session, Ray(device.devicePose.translation, device.devicePose.forward))
            .firstOrNull()
        val result = (hit?.trackable as? Anchorable<*>)?.createAnchor(hit.hitPose)
        when (result) {
            is AnchorCreateSuccess -> {
                replaceAnchor(result.anchor)
                report("$prefix ${hit.distance.format()} m away.")
            }
            is AnchorCreateResourcesExhausted ->
                report("Anchor creation failed because XR anchor resources are exhausted.")
            is AnchorCreateTrackingUnavailable ->
                report("Anchor creation is waiting for reliable tracking.")
            null -> report("Anchor: point at a tracked plane; no surface hit yet.")
            else -> report("Anchor creation returned an unsupported result.")
        }
    }

    private fun sampleDepth(session: Session) {
        val device = XrDevice.getCurrentDevice(activity)
        val depth = if (device.isRenderingModeSupported(RenderingMode.STEREO)) {
            Depth.left(session)
        } else {
            Depth.mono(session)
        }
        val state = depth.state.value
        val map = state.smoothDepthMap ?: state.rawDepthMap
        if (state.width == 0 || state.height == 0 || map == null || map.capacity() == 0) {
            report("Depth: waiting for the first live depth map.")
            return
        }
        val index = (state.height / 2) * state.width + state.width / 2
        if (index >= map.limit()) {
            report("Depth buffer does not contain the centre sample.")
            return
        }
        val metres = map.get(index)
        if (!metres.isFinite() || metres <= 0f) {
            report("Depth: the centre sample is not valid yet.")
            return
        }
        val confidence =
            state.smoothConfidenceMap ?: state.rawConfidenceMap
        val score = confidence?.takeIf { it.limit() > index }?.get(index)?.toInt()?.and(0xFF)
        report("Depth at the centre ray is ${metres.format()} m; confidence ${score ?: "unavailable"}.")
    }

    private fun sampleBounds(session: Session) {
        val tracked = objectFlow(session).value.filter { it.state.value.trackingState == TrackingState.TRACKING }
        if (tracked.isEmpty()) {
            report("Bounds: scanning for keyboards, mice, and laptops.")
            return
        }
        val state = tracked.first().state.value
        val size = state.extents
        report(
            "Bounds: ${state.category}, ${(size.width * 100f).format()} by " +
                "${(size.height * 100f).format()} by ${(size.depth * 100f).format()} cm."
        )
    }

    private fun sampleMarkers(session: Session) {
        val qr = qrFlow(session).value.map { it.state.value }.firstOrNull { it.trackingState == TrackingState.TRACKING }
        val qrStatus = qr?.let {
            "QR ${it.data.take(80)} at ${it.extents.width.format()} by ${it.extents.height.format()} m"
        }
        val targets = images ?: AugmentedImage.subscribe(session).also { images = it }
        val image = targets.value.map { it.state.value }.firstOrNull { it.trackingState == TrackingState.TRACKING }
        val imageStatus = image?.let {
            val position = it.centerPose.translation
            "Asha & Kabir at (${position.x.format()}, ${position.y.format()}, ${position.z.format()}) m"
        }
        report(
            listOfNotNull(qrStatus, imageStatus).joinToString("; ")
                .ifEmpty { "Markers: waiting for a QR code or the invitation illustration." }
        )
    }

    private fun planeFlow(session: Session) =
        planes ?: Plane.subscribe(session).also { planes = it }

    private fun objectFlow(session: Session) =
        objects ?: AugmentedObject.subscribe(session).also { objects = it }

    private fun qrFlow(session: Session) =
        qrCodes ?: QrCode.subscribe(session).also { qrCodes = it }

    private fun replaceAnchor(newAnchor: Anchor) {
        anchor?.detach()
        anchor = newAnchor
    }

    private fun invitationDatabase(): AugmentedImageDatabase {
        val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val bitmap = checkNotNull(BitmapFactory.decodeResource(activity.resources, R.drawable.invitation, options)) {
            "Could not decode the wedding artwork."
        }
        return AugmentedImageDatabase().apply {
            addAugmentedImageDatabaseEntry(AugmentedImageDatabaseEntryMode.DYNAMIC, bitmap, 0f)
        }
    }

    private fun Float.format(): String = "%.2f".format(this)

    companion object {
        private const val PREFERENCES = "xr_live"
        private const val PERSISTED_ANCHOR = "last_local_anchor_uuid"
    }
}
