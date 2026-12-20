#ifndef STREAM_LOOKUP_H
#define STREAM_LOOKUP_H

#include "../models/MediaModels.h"

class StreamLookup {
public:
    explicit StreamLookup(int bucketCount = 53);
    ~StreamLookup();

    StreamLookup(const StreamLookup&) = delete;
    StreamLookup& operator=(const StreamLookup&) = delete;

    void clear();
    void insert(MediaItem* item);
    // O(1) expected exact lookup through the chained hash table.
    MediaItem* findById(const string& id) const;
    // O(p + k) prefix traversal and result collection in the custom trie.
    int searchPrefix(const string& prefix, MediaItem** output, int maxItems) const;
    int bucketCount() const;
    int itemCount() const;
    int collisionCount() const;
    int bucketSize(int index) const;

private:
    struct HashEntry {
        string key;
        MediaItem* item;
        HashEntry* next;
    };

    struct TrieNode {
        TrieNode* children[37];
        MediaItem* item;
        TrieNode();
    };

    HashEntry** buckets;
    int bucketsLength;
    int entries;
    int collisions;
    TrieNode* root;

    unsigned long hash(const string& value) const;
    static int charIndex(char value);
    static string normalize(const string& value);
    static void collect(TrieNode* node, MediaItem** output, int maxItems,
                        int& count);
    static void destroyTrie(TrieNode* node);
};

#endif
