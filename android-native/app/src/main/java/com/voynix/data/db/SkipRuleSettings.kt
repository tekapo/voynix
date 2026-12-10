package com.voynix.data.db

import com.voynix.logic.EXCLUDE_SKIPPED_KEY
import com.voynix.logic.SKIP_EXCLUDE_MIN_KEY
import com.voynix.logic.SKIP_EXCLUDE_MORE_THAN_PLAYS_KEY
import com.voynix.logic.SkipRule
import com.voynix.logic.parseSkipRule
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** The stored "often skipped" rule, following its three settings rows. */
fun SettingsDao.observeSkipRule(): Flow<SkipRule> = combine(
    observe(EXCLUDE_SKIPPED_KEY),
    observe(SKIP_EXCLUDE_MIN_KEY),
    observe(SKIP_EXCLUDE_MORE_THAN_PLAYS_KEY),
    ::parseSkipRule,
)

/** A one-off read of the same rule. */
suspend fun SettingsDao.getSkipRule(): SkipRule = parseSkipRule(
    get(EXCLUDE_SKIPPED_KEY),
    get(SKIP_EXCLUDE_MIN_KEY),
    get(SKIP_EXCLUDE_MORE_THAN_PLAYS_KEY),
)
