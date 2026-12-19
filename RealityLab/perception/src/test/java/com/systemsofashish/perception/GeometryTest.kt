package com.systemsofashish.perception

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GeometryTest {
    @Test fun hitsAreOrderedAndRespectTheEdgesOfTheTable() {
        val surfaces = listOf(floor, table)
        val through = trace(eye, Point(1f, -1f), surfaces)
        assertEquals(listOf(table, floor), through.map { it.surface })
        assertEquals(-.2f, through.first().point.x, .0001f)
        assertEquals(floor, trace(eye, Point(.1f, -1f), surfaces).single().surface)
        assertTrue(trace(eye, Point(1f, 0f), surfaces).isEmpty())
        assertTrue(trace(eye, Point(0f, 1f), surfaces).isEmpty())
    }

    @Test fun neighbouringQuadsShareAnEdgeButNoTriangles() {
        val faces = triangles(3, 2)
        assertEquals(4, faces.distinct().size)
        assertEquals((0..5).toSet(), faces.flatMap { it.toList() }.toSet())
        assertEquals(setOf(1, 4), faces[1].toList().intersect(faces[2].toList().toSet()))
    }
}
