package com.systemsofashish.perception

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Rule
import org.junit.Test

class RehearsalTest {
    @get:Rule val rule = createAndroidComposeRule<PerceptionActivity>()

    private fun slide(value: Float) {
        rule.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.SetProgress)).performSemanticsAction(SemanticsActions.SetProgress) {
            it(value)
        }
    }

    @Test fun moveRayPastTableAndTurnTheWeddingCode() {
        rule.onNodeWithText("Raycast").performClick()
        rule.onNodeWithText("Nearest hit: Table", substring = true).assertIsDisplayed()
        slide(.05f)
        rule.onNodeWithText("Nearest hit: Floor", substring = true).assertIsDisplayed()
        rule.onNodeWithText("Marker").performClick()
        val url = "https://imdigitalashish.github.io/shaadi-webar/"
        for (degrees in listOf(0, 45, 90)) {
            slide(degrees / 90f)
            val decoded = rule.onAllNodesWithContentDescription("QR at $degrees degrees: $url")
            rule.waitUntil(6000) {
                decoded.fetchSemanticsNodes().isNotEmpty() ||
                    rule.onAllNodesWithContentDescription("No QR found").fetchSemanticsNodes().isNotEmpty()
            }
            rule.onNodeWithContentDescription("QR at $degrees degrees: $url").assertExists()
        }
    }
}
