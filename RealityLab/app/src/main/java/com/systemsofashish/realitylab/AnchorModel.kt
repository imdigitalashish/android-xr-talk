package com.systemsofashish.realitylab

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

// Metres in the horizontal plane. These are controlled inputs, not sensor data.
data class PointXZ(val x: Double, val z: Double) {
    fun distanceTo(other: PointXZ) = hypot(x - other.x, z - other.z)

    fun rotateAbout(pivot: PointXZ, radians: Double): PointXZ {
        val dx = x - pivot.x
        val dz = z - pivot.z
        return PointXZ(
            pivot.x + dx * cos(radians) - dz * sin(radians),
            pivot.z + dx * sin(radians) + dz * cos(radians)
        )
    }
}

data class AnchorModel(
    val shared: Boolean = false,
    val applied: Boolean = false,
    val degrees: Float = 1f,
    val radius: Float = 0.5f,
    val shiftCm: Float = 4f
) {
    val pivot = PointXZ(-radius.toDouble(), 0.0)
    val angle = if (applied) Math.toRadians(degrees.toDouble()) else 0.0
    val centres = reference.map { p ->
        when {
            !applied -> p
            shared -> p.rotateAbout(pivot, angle)
            else -> p.copy(x = p.x + (p.x / pitch) * shiftCm / 100.0)
        }
    }
    val centreOffsetCm = reference[4].distanceTo(centres[4]) * 100
    val shapeErrorCm = reference.indices.maxOf { i ->
        (0..i).maxOf { j ->
            abs(centres[i].distanceTo(centres[j]) - reference[i].distanceTo(reference[j]))
        }
    } * 100

    companion object {
        private const val pitch = 0.5
        val reference = List(9) { PointXZ((it % 3 - 1) * pitch, (it / 3 - 1) * pitch) }
    }
}
