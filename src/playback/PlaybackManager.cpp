#include "PlaybackManager.h"

PlaybackManager::PlaybackManager()
    : episodeHead(NULL), episodeTail(NULL), current(NULL), episodes(0),
      historyTop(NULL), historyItems(0) {}

PlaybackManager::~PlaybackManager() {
    clearEpisodes();
    clearHistory();
}

void PlaybackManager::clearEpisodes() {
    EpisodeNode* node = episodeHead;
    while (node != NULL) {
        EpisodeNode* next = node->next;
        delete node;
        node = next;
    }
    episodeHead = NULL;
    episodeTail = NULL;
    current = NULL;
    episodes = 0;
}

void PlaybackManager::setEpisodes(const EpisodeEntry* episodesList, int count) {
    clearEpisodes();
    for (int i = 0; i < count; ++i) {
        EpisodeNode* node = new EpisodeNode;
        node->value = episodesList[i];
        node->previous = episodeTail;
        node->next = NULL;
        if (episodeTail != NULL) {
            episodeTail->next = node;
        } else {
            episodeHead = node;
        }
        episodeTail = node;
        if (current == NULL) {
            current = node;
        }
        ++episodes;
    }
}

bool PlaybackManager::step(bool next, EpisodeEntry& episode) {
    if (current == NULL) {
        return false;
    }
    EpisodeNode* candidate = next ? current->next : current->previous;
    if (candidate == NULL) {
        return false;
    }
    current = candidate;
    episode = current->value;
    return true;
}

bool PlaybackManager::currentEpisode(EpisodeEntry& episode) const {
    if (current == NULL) {
        return false;
    }
    episode = current->value;
    return true;
}

int PlaybackManager::episodeCount() const {
    return episodes;
}

int PlaybackManager::episodeSnapshot(EpisodeEntry* output, int maxItems) const {
    int copied = 0;
    for (EpisodeNode* node = episodeHead; node != NULL && copied < maxItems;
         node = node->next) {
        output[copied++] = node->value;
    }
    return copied;
}

void PlaybackManager::pushHistory(const HistoryEntry& entry) {
    HistoryNode* node = new HistoryNode;
    node->value = entry;
    node->next = historyTop;
    historyTop = node;
    ++historyItems;
}

bool PlaybackManager::popHistory(HistoryEntry& entry) {
    if (historyTop == NULL) {
        return false;
    }
    HistoryNode* node = historyTop;
    entry = node->value;
    historyTop = node->next;
    delete node;
    --historyItems;
    return true;
}

bool PlaybackManager::peekHistory(HistoryEntry& entry) const {
    if (historyTop == NULL) {
        return false;
    }
    entry = historyTop->value;
    return true;
}

int PlaybackManager::historyCount() const {
    return historyItems;
}

int PlaybackManager::historySnapshot(HistoryEntry* output, int maxItems) const {
    int copied = 0;
    for (HistoryNode* node = historyTop; node != NULL && copied < maxItems;
         node = node->next) {
        output[copied++] = node->value;
    }
    return copied;
}

void PlaybackManager::clearHistory() {
    HistoryEntry entry;
    while (popHistory(entry)) {}
}
