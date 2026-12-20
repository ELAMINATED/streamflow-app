#include "SourceRouter.h"

SourceRouter::SourceRouter(int capacity)
    : heap(NULL), heapSize(0), heapCapacity(capacity > 0 ? capacity : 1) {
    heap = new HeapEntry[heapCapacity];
}

SourceRouter::~SourceRouter() {
    delete[] heap;
}

int SourceRouter::priority(const MirrorSource& source) {
    return source.latencyMs + (source.online ? 0 : 100000);
}

void SourceRouter::clear() {
    heapSize = 0;
}

bool SourceRouter::load(const MirrorSource* sources, int count) {
    clear();
    if (count > heapCapacity) {
        return false;
    }
    for (int i = 0; i < count; ++i) {
        addSource(sources[i]);
    }
    return true;
}

bool SourceRouter::addSource(const MirrorSource& source) {
    if (heapSize >= heapCapacity) {
        return false;
    }
    heap[heapSize].source = source;
    heap[heapSize].effectiveLatency = priority(source);
    siftUp(heapSize++);
    return true;
}

bool SourceRouter::markCurrentSourceFailed(MirrorSource& nextSource) {
    if (heapSize == 0 || !heap[0].source.online) {
        return false;
    }
    heap[0].source.online = false;
    heap[0].effectiveLatency = priority(heap[0].source);
    siftDown(0);
    return currentSource(nextSource);
}

bool SourceRouter::currentSource(MirrorSource& source) const {
    if (heapSize == 0 || !heap[0].source.online) {
        return false;
    }
    source = heap[0].source;
    return true;
}

int SourceRouter::size() const {
    return heapSize;
}

int SourceRouter::snapshot(MirrorSource* output, int maxItems) const {
    int copied = heapSize < maxItems ? heapSize : maxItems;
    for (int i = 0; i < copied; ++i) {
        output[i] = heap[i].source;
    }
    return copied;
}

int SourceRouter::sortedSnapshot(MirrorSource* output, int maxItems) const {
    int copied = heapSize < maxItems ? heapSize : maxItems;
    for (int i = 0; i < copied; ++i) {
        output[i] = heap[i].source;
    }
    for (int i = 1; i < copied; ++i) {
        MirrorSource value = output[i];
        int valuePriority = priority(value);
        int j = i - 1;
        while (j >= 0 && priority(output[j]) > valuePriority) {
            output[j + 1] = output[j];
            --j;
        }
        output[j + 1] = value;
    }
    return copied;
}

void SourceRouter::swapEntries(int left, int right) {
    HeapEntry temporary = heap[left];
    heap[left] = heap[right];
    heap[right] = temporary;
}

void SourceRouter::siftUp(int index) {
    while (index > 0) {
        int parent = (index - 1) / 2;
        if (heap[parent].effectiveLatency <= heap[index].effectiveLatency) {
            break;
        }
        swapEntries(parent, index);
        index = parent;
    }
}

void SourceRouter::siftDown(int index) {
    while (true) {
        int smallest = index;
        int left = index * 2 + 1;
        int right = left + 1;
        if (left < heapSize &&
            heap[left].effectiveLatency < heap[smallest].effectiveLatency) {
            smallest = left;
        }
        if (right < heapSize &&
            heap[right].effectiveLatency < heap[smallest].effectiveLatency) {
            smallest = right;
        }
        if (smallest == index) {
            break;
        }
        swapEntries(index, smallest);
        index = smallest;
    }
}
