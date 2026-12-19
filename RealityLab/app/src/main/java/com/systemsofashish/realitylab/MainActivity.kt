package com.systemsofashish.realitylab

import android.annotation.SuppressLint
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CornerSize
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.xr.compose.platform.LocalSession
import androidx.xr.compose.platform.LocalSpatialCapabilities
import androidx.xr.compose.platform.LocalSpatialConfiguration
import androidx.xr.compose.spatial.ContentEdge
import androidx.xr.compose.spatial.Orbiter
import androidx.xr.compose.spatial.Subspace
import androidx.xr.compose.subspace.SpatialPanel
import androidx.xr.compose.subspace.SpatialRow
import androidx.xr.compose.subspace.layout.SpatialRoundedCornerShape
import androidx.xr.compose.subspace.layout.SubspaceModifier
import androidx.xr.compose.subspace.layout.height
import androidx.xr.compose.subspace.layout.movable
import androidx.xr.compose.subspace.layout.resizable
import androidx.xr.compose.subspace.layout.width
import com.systemsofashish.realitylab.ui.theme.RealityLabTheme

class MainActivity : ComponentActivity() {

    @SuppressLint("RestrictedApi")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            RealityLabTheme {
                var model by rememberSaveable(stateSaver = modelSaver) { mutableStateOf(AnchorModel()) }
                if (!packageManager.hasSystemFeature("android.software.xr.api.spatial")) {
                    LabWindow(model, { model = it }) {}
                    return@RealityLabTheme
                }
                val spatialConfiguration = LocalSpatialConfiguration.current
                if (LocalSpatialCapabilities.current.isSpatialUiEnabled) {
                    Subspace {
                        SpatialRow {
                            SpatialPanel(SubspaceModifier.width(820.dp).height(660.dp).movable().resizable()) {
                                LabViewport(model, Modifier) {
                                    model = AnchorModel()
                                }
                                Orbiter(
                                    position = ContentEdge.Top,
                                    offset = 20.dp,
                                    alignment = Alignment.End,
                                    shape = SpatialRoundedCornerShape(CornerSize(28.dp))
                                ) {
                                    HomeSpaceModeIconButton(
                                        spatialConfiguration::requestHomeSpaceMode,
                                        Modifier.size(56.dp)
                                    )
                                }
                            }
                            SpatialPanel(SubspaceModifier.width(400.dp).height(660.dp).movable()) {
                                LabControls(model, Modifier) { model = it }
                            }
                        }
                    }
                } else {
                    val canExpand = LocalSession.current != null
                    LabWindow(model, { model = it }) {
                        if (canExpand) FullSpaceModeIconButton(spatialConfiguration::requestFullSpaceMode)
                    }
                }
            }
        }
    }
}

private val modelSaver = listSaver<AnchorModel, Any>(
    save = { listOf(it.shared, it.applied, it.degrees, it.radius, it.shiftCm) },
    restore = { AnchorModel(it[0] as Boolean, it[1] as Boolean, it[2] as Float, it[3] as Float, it[4] as Float) }
)

@Composable
fun FullSpaceModeIconButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    IconButton(onClick = onClick, modifier = modifier) {
        Icon(
            painter = painterResource(id = R.drawable.ic_full_space_mode_switch),
            contentDescription = stringResource(R.string.switch_to_full_space_mode)
        )
    }
}

@Composable
fun HomeSpaceModeIconButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    FilledTonalIconButton(onClick = onClick, modifier = modifier) {
        Icon(
            painter = painterResource(id = R.drawable.ic_home_space_mode_switch),
            contentDescription = stringResource(R.string.switch_to_home_space_mode)
        )
    }
}

@Preview(name = "Stage", widthDp = 1100, heightDp = 640)
@Preview(name = "Handset", widthDp = 390, heightDp = 840)
@Composable
private fun LabPreview() {
    RealityLabTheme {
        var model by rememberSaveable(stateSaver = modelSaver) { mutableStateOf(AnchorModel(applied = true)) }
        LabWindow(model, { model = it }) {}
    }
}