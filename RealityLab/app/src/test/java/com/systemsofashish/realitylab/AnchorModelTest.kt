package com.systemsofashish.realitylab

import org.junit.Assert.assertEquals
import org.junit.Test

class AnchorModelTest {
    @Test
    fun commonRotationPreservesShapeEvenWhenThePivotIsFar() {
        val model = AnchorModel(shared = true, applied = true, radius = 5f, degrees = 1f)
        assertEquals(0.0, model.shapeErrorCm, 1e-8)
        assertEquals(8.7265, model.centreOffsetCm, 1e-4)
        assertEquals(0.0, model.copy(radius = 0f).centreOffsetCm, 1e-8)
    }

    @Test
    fun oppositeShiftsChangeTheSpanButLeaveTheCentreInPlace() {
        val model = AnchorModel(applied = true, shiftCm = 4f)
        assertEquals(8.0, model.shapeErrorCm, 1e-8)
        assertEquals(0.0, model.centreOffsetCm, 1e-8)
        assertEquals(AnchorModel.reference, model.copy(applied = false).centres)
    }
}