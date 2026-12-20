#include "StreamLookup.h"

#include <cctype>

StreamLookup::TrieNode::TrieNode() : item(NULL) {
    for (int i = 0; i < 37; ++i) {
        children[i] = NULL;
    }
}

StreamLookup::StreamLookup(int bucketCount)
    : bucketsLength(bucketCount > 0 ? bucketCount : 1), entries(0),
      collisions(0), root(new TrieNode()) {
    buckets = new HashEntry*[bucketsLength];
    for (int i = 0; i < bucketsLength; ++i) {
        buckets[i] = NULL;
    }
}

StreamLookup::~StreamLookup() {
    clear();
    destroyTrie(root);
    delete[] buckets;
}

unsigned long StreamLookup::hash(const string& value) const {
    unsigned long result = 5381;
    for (size_t i = 0; i < value.size(); ++i) {
        result = ((result << 5) + result) + value[i];
    }
    return result % static_cast<unsigned long>(bucketsLength);
}

int StreamLookup::charIndex(char value) {
    unsigned char c = static_cast<unsigned char>(value);
    if (c >= 'a' && c <= 'z') return c - 'a';
    if (c >= '0' && c <= '9') return 26 + c - '0';
    return 36;
}

string StreamLookup::normalize(const string& value) {
    string normalized;
    for (size_t i = 0; i < value.size(); ++i) {
        unsigned char c = static_cast<unsigned char>(value[i]);
        if (isalnum(c)) {
            normalized.push_back(static_cast<char>(tolower(c)));
        }
    }
    return normalized;
}

void StreamLookup::insert(MediaItem* item) {
    if (item == NULL) return;
    unsigned long index = hash(item->id);
    HashEntry* entry = new HashEntry;
    entry->key = item->id;
    entry->item = item;
    entry->next = buckets[index];
    if (entry->next != NULL) ++collisions;
    buckets[index] = entry;
    ++entries;

    string title = normalize(item->title);
    TrieNode* node = root;
    for (size_t i = 0; i < title.size(); ++i) {
        int child = charIndex(title[i]);
        if (node->children[child] == NULL) {
            node->children[child] = new TrieNode();
        }
        node = node->children[child];
    }
    node->item = item;
}

MediaItem* StreamLookup::findById(const string& id) const {
    unsigned long index = hash(id);
    for (HashEntry* entry = buckets[index]; entry != NULL; entry = entry->next) {
        if (entry->key == id) return entry->item;
    }
    return NULL;
}

void StreamLookup::collect(TrieNode* node, MediaItem** output, int maxItems,
                           int& count) {
    if (node == NULL || count >= maxItems) return;
    if (node->item != NULL) output[count++] = node->item;
    for (int i = 0; i < 37 && count < maxItems; ++i) {
        collect(node->children[i], output, maxItems, count);
    }
}

int StreamLookup::searchPrefix(const string& prefix, MediaItem** output,
                               int maxItems) const {
    string normalized = normalize(prefix);
    TrieNode* node = root;
    for (size_t i = 0; i < normalized.size(); ++i) {
        node = node->children[charIndex(normalized[i])];
        if (node == NULL) return 0;
    }
    int count = 0;
    collect(node, output, maxItems, count);
    return count;
}

int StreamLookup::bucketCount() const {
    return bucketsLength;
}

int StreamLookup::itemCount() const {
    return entries;
}

int StreamLookup::collisionCount() const {
    return collisions;
}

int StreamLookup::bucketSize(int index) const {
    if (index < 0 || index >= bucketsLength) return 0;
    int count = 0;
    for (HashEntry* entry = buckets[index]; entry != NULL; entry = entry->next) {
        ++count;
    }
    return count;
}

void StreamLookup::destroyTrie(TrieNode* node) {
    if (node == NULL) return;
    for (int i = 0; i < 37; ++i) {
        destroyTrie(node->children[i]);
    }
    delete node;
}

void StreamLookup::clear() {
    for (int i = 0; i < bucketsLength; ++i) {
        HashEntry* entry = buckets[i];
        while (entry != NULL) {
            HashEntry* next = entry->next;
            delete entry;
            entry = next;
        }
        buckets[i] = NULL;
    }
    entries = 0;
    collisions = 0;
    destroyTrie(root);
    root = new TrieNode();
}
