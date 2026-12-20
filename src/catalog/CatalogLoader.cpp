#include "CatalogLoader.h"

#include <fstream>
#include <sstream>

using namespace std;

CatalogLoader::CatalogLoader() : items(NULL), count(0), capacity(0) {
    ensureCapacity(MAX_MEDIA_ITEMS);
}

CatalogLoader::~CatalogLoader() {
    delete[] items;
}

bool CatalogLoader::ensureCapacity(int required) {
    if (required <= capacity) {
        return true;
    }

    int nextCapacity = capacity == 0 ? 16 : capacity;
    while (nextCapacity < required) {
        nextCapacity *= 2;
    }

    MediaItem* nextItems = new MediaItem[nextCapacity];
    for (int i = 0; i < count; ++i) {
        nextItems[i] = items[i];
    }
    delete[] items;
    items = nextItems;
    capacity = nextCapacity;
    return true;
}

bool CatalogLoader::parseLine(const string& line, MediaItem& item) {
    string fields[14];
    stringstream row(line);
    for (int i = 0; i < 13; ++i) {
        if (!getline(row, fields[i], '|')) {
            return false;
        }
    }
    getline(row, fields[13]);

    if (fields[0].empty() || fields[2].empty()) {
        return false;
    }

    item.id = fields[0];
    item.type = fields[1];
    item.title = fields[2];
    item.category = fields[1];
    item.genre = fields[3];
    item.year = fields[4];
    item.rating = fields[5].empty() ? 0.0 : stod(fields[5]);
    item.duration = fields[6];
    item.resolution = fields[7];
    item.posterUrl = fields[8];
    item.description = fields[9];
    item.seriesId = fields[10];
    size_t first = item.seriesId.find_first_not_of(" \t\r\n");
    if (first == string::npos) {
        item.seriesId.clear();
    } else {
        size_t last = item.seriesId.find_last_not_of(" \t\r\n");
        item.seriesId = item.seriesId.substr(first, last - first + 1);
    }
    item.season = fields[11].empty() ? 0 : stoi(fields[11]);
    item.episode = fields[12].empty() ? 0 : stoi(fields[12]);

    stringstream sourceList(fields[13]);
    string sourceField;
    while (getline(sourceList, sourceField, ';') &&
           item.sourceCount < MAX_MEDIA_SOURCES) {
        string parts[6];
        stringstream sourceRow(sourceField);
        bool complete = true;
        for (int i = 0; i < 6; ++i) {
            if (!getline(sourceRow, parts[i], '^')) {
                complete = false;
                break;
            }
        }
        if (!complete) {
            continue;
        }
        MirrorSource& source = item.sources[item.sourceCount++];
        source.id = parts[0];
        source.name = parts[1];
        source.url = parts[2];
        source.protocol = parts[3];
        source.latencyMs = stoi(parts[4]);
        source.online = parts[5] == "1";
    }

    return item.sourceCount > 0;
}

bool CatalogLoader::load(const string& path) {
    ifstream input(path.c_str());
    if (!input) {
        return false;
    }

    string line;
    while (getline(input, line)) {
        if (line.empty() || line[0] == '#') {
            continue;
        }
        MediaItem item;
        try {
            if (!parseLine(line, item)) {
                continue;
            }
        } catch (...) {
            continue;
        }
        if (count >= MAX_MEDIA_ITEMS || find(item.id) != NULL) {
            continue;
        }
        ensureCapacity(count + 1);
        items[count++] = item;
    }
    return true;
}

bool CatalogLoader::save(const string& path) const {
    ofstream output(path.c_str(), ios::trunc);
    if (!output) {
        return false;
    }
    for (int i = 0; i < count; ++i) {
        const MediaItem& item = items[i];
        output << item.id << '|' << item.type << '|' << item.title << '|'
               << item.genre << '|' << item.year << '|' << item.rating << '|'
               << item.duration << '|' << item.resolution << '|'
               << item.posterUrl
               << '|' << item.description << '|' << item.seriesId << '|'
               << item.season << '|' << item.episode << '|';
        for (int j = 0; j < item.sourceCount; ++j) {
            const MirrorSource& source = item.sources[j];
            if (j != 0) {
                output << ';';
            }
            output << source.id << '^' << source.name << '^' << source.url << '^'
                   << source.protocol << '^' << source.latencyMs << '^'
                   << (source.online ? 1 : 0);
        }
        output << '\n';
    }
    return output.good();
}

int CatalogLoader::size() const {
    return count;
}

MediaItem* CatalogLoader::addItem(const MediaItem& item) {
    if (count >= MAX_MEDIA_ITEMS || item.id.empty() ||
        find(item.id) != NULL) {
        return NULL;
    }
    if (!ensureCapacity(count + 1)) return NULL;
    items[count] = item;
    return &items[count++];
}

MediaItem* CatalogLoader::at(int index) {
    return index >= 0 && index < count ? &items[index] : NULL;
}

const MediaItem* CatalogLoader::at(int index) const {
    return index >= 0 && index < count ? &items[index] : NULL;
}

MediaItem* CatalogLoader::find(const string& id) {
    for (int i = 0; i < count; ++i) {
        if (items[i].id == id) {
            return &items[i];
        }
    }
    return NULL;
}

const MediaItem* CatalogLoader::find(const string& id) const {
    for (int i = 0; i < count; ++i) {
        if (items[i].id == id) {
            return &items[i];
        }
    }
    return NULL;
}

bool CatalogLoader::addSource(const string& id, const MirrorSource& source) {
    MediaItem* item = find(id);
    if (item == NULL || item->sourceCount >= MAX_MEDIA_SOURCES) {
        return false;
    }
    item->sources[item->sourceCount++] = source;
    return true;
}
