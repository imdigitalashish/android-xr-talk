package com.systemsofashish.perception

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

// The rehearsal is a side view in metres, with +y pointing up.
data class Point(val x: Float, val y: Float)
data class Surface(val name: String, val height: Float, val left: Float, val right: Float)
data class Hit(val surface: Surface, val point: Point, val t: Float)

val table = Surface("Table", .8f, -.48f, .65f)
val floor = Surface("Floor", 0f, -2f, 2f)
val eye = Point(-1f, 1.6f)

fun trace(origin: Point, direction: Point, surfaces: List<Surface>): List<Hit> {
    if (abs(direction.y) < 0.00001f) return emptyList()
    return surfaces.mapNotNull { surface ->
        val t = (surface.height - origin.y) / direction.y
        val x = origin.x + t * direction.x
        if (t < 0 || x !in surface.left..surface.right) null
        else Hit(surface, Point(x, surface.height), t)
    }.sortedBy { it.t }
}

fun triangles(columns: Int, rows: Int): List<Triple<Int, Int, Int>> = buildList {
    for (y in 0 until rows - 1) for (x in 0 until columns - 1) {
        val a = y * columns + x
        add(Triple(a, a + 1, a + columns))
        add(Triple(a + 1, a + columns + 1, a + columns))
    }
}

fun isOccluded(realDepth: Float, virtualDepth: Float) = realDepth < virtualDepth

fun rotatedCorners(angle: Float): List<Point> {
    val rectangle = listOf(Point(-1f, -.42f), Point(1f, -.42f), Point(1f, .42f), Point(-1f, .42f))
    return rectangle.map { (x, y) ->
        Point(x * cos(angle) - y * sin(angle), x * sin(angle) + y * cos(angle))
    }
}

fun axisAlignedBounds(points: List<Point>) = Pair(
    Point(points.minOf { it.x }, points.minOf { it.y }),
    Point(points.maxOf { it.x }, points.maxOf { it.y })
)
