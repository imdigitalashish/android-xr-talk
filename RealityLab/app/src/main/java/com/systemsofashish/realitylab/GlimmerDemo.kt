package com.systemsofashish.realitylab

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.xr.glimmer.Button
import androidx.xr.glimmer.GlimmerTheme
import androidx.xr.glimmer.Text
import androidx.xr.glimmer.calculateContentColor

@Composable
fun CorrectionButton(applied: Boolean, onClick: () -> Unit) {
    GlimmerTheme {
        val background = if (applied) Color(0xFF153748) else Color(0xFFFFB454)
        Button(
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
            color x= background,
            contentColor = calculateContentColor(background)
        ) {
            Text(stringResource(if (applied) R.string.undo else R.string.apply))
        }
    }
}

@Preview(name = "Glimmer - toggle correction", widthDp = 360, showBackground = true, backgroundColor = 0xFF10232D)
@Composable
private fun CorrectionPreview() {
    var applied by remember { mutableStateOf(false) }
    CorrectionButton(applied) { applied = !applied }
}
