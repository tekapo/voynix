package com.voynix.ui.library

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.voynix.R
import com.voynix.artwork.ArtistArtResolver
import com.voynix.artwork.ArtistImage
import com.voynix.library.LibraryViewModel
import com.voynix.ui.components.EmptyState
import kotlinx.coroutines.flow.StateFlow

/** Artists / Albums index — a searchable, alphabetized name list that drills into a [TrackListScreen]. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NameListScreen(
    title: String,
    names: StateFlow<List<String>>,
    onBack: () -> Unit,
    onSelectLibrary: () -> Unit,
    onClick: (String) -> Unit,
    vm: LibraryViewModel,
    /** Non-null only for the Artists list — Albums has no per-row art here (see AlbumDetail instead). */
    artistArt: ArtistArtResolver? = null,
    /** Albums only: shows the "All / Favorites" chips and a star on favorite albums. */
    showFavorites: Boolean = false,
) {
    var query by rememberSaveable { mutableStateOf("") }
    var searchOpen by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(Unit) { onSelectLibrary() }
    LaunchedEffect(query) { vm.setSearch(query) }

    val allNames by names.collectAsState()
    val favorites by vm.favoriteAlbums.collectAsState()
    val favoritesOnly by vm.favoriteAlbumsOnly.collectAsState()
    val filtering = showFavorites && favoritesOnly
    val list = if (filtering) allNames.filter { it in favorites } else allNames

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.name_list_back))
                    }
                },
                actions = {
                    IconButton(onClick = { searchOpen = !searchOpen; if (!searchOpen) query = "" }) {
                        Icon(Icons.Filled.Search, contentDescription = stringResource(R.string.name_list_search))
                    }
                },
            )
        },
    ) { padding ->
        Column(modifier = Modifier.padding(padding).fillMaxSize()) {
            if (searchOpen) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    label = { Text(stringResource(R.string.name_list_search)) },
                    singleLine = true,
                )
            }
            if (showFavorites) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = !favoritesOnly,
                        onClick = { vm.setFavoriteAlbumsOnly(false) },
                        label = { Text(stringResource(R.string.album_filter_all)) },
                    )
                    FilterChip(
                        selected = favoritesOnly,
                        onClick = { vm.setFavoriteAlbumsOnly(true) },
                        label = { Text(stringResource(R.string.album_filter_favorites)) },
                        leadingIcon = { Icon(Icons.Filled.Star, contentDescription = null, modifier = Modifier.size(FilterChipDefaults.IconSize)) },
                    )
                }
            }
            if (list.isEmpty()) {
                // With no search text, an empty filtered list means nothing is marked.
                val noFavorites = filtering && query.isBlank()
                EmptyState(
                    icon = if (noFavorites) Icons.Filled.Star else Icons.Filled.Search,
                    title = stringResource(if (noFavorites) R.string.album_no_favorites else R.string.name_list_no_results),
                    modifier = Modifier.padding(top = 24.dp),
                )
            } else {
                LazyColumn(modifier = Modifier.fillMaxSize()) {
                    items(list, key = { it }) { name ->
                        ListItem(
                            leadingContent = artistArt?.let { resolver ->
                                { ArtistImage(resolver = resolver, artist = name, size = 40.dp) }
                            },
                            headlineContent = { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            trailingContent = {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    if (showFavorites && name in favorites) {
                                        Icon(
                                            Icons.Filled.Star,
                                            contentDescription = stringResource(R.string.album_favorite),
                                            tint = MaterialTheme.colorScheme.tertiary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null)
                                }
                            },
                            modifier = Modifier.fillMaxWidth().clickable { onClick(name) },
                        )
                    }
                }
            }
        }
    }
}
