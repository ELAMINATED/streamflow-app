#include "PacketBuffer.h"

PacketBuffer::PacketBuffer(int capacity)
    : slots(NULL), bufferCapacity(capacity > 0 ? capacity : 1),
      front(0), rear(-1), itemCount(0) {
    slots = new MediaPacket[bufferCapacity];
}

PacketBuffer::~PacketBuffer() {
    delete[] slots;
}

bool PacketBuffer::enqueue(const MediaPacket& packet) {
    if (itemCount == bufferCapacity) {
        return false;
    }
    rear = (rear + 1) % bufferCapacity;
    slots[rear] = packet;
    ++itemCount;
    return true;
}

bool PacketBuffer::dequeue(MediaPacket& packet) {
    if (itemCount == 0) {
        return false;
    }
    packet = slots[front];
    front = (front + 1) % bufferCapacity;
    --itemCount;
    if (itemCount == 0) {
        front = 0;
        rear = -1;
    }
    return true;
}

int PacketBuffer::count() const {
    return itemCount;
}

int PacketBuffer::capacity() const {
    return bufferCapacity;
}

int PacketBuffer::frontIndex() const {
    return itemCount == 0 ? -1 : front;
}

int PacketBuffer::rearIndex() const {
    return itemCount == 0 ? -1 : rear;
}

double PacketBuffer::fillPercentage() const {
    return bufferCapacity == 0 ? 0.0
                               : 100.0 * itemCount / bufferCapacity;
}

int PacketBuffer::snapshot(MediaPacket* output, int maxItems) const {
    int copied = itemCount < maxItems ? itemCount : maxItems;
    for (int i = 0; i < copied; ++i) {
        output[i] = slots[(front + i) % bufferCapacity];
    }
    return copied;
}

bool PacketBuffer::slotUsed(int index) const {
    if (index < 0 || index >= bufferCapacity) return false;
    for (int i = 0; i < itemCount; ++i) {
        if ((front + i) % bufferCapacity == index) return true;
    }
    return false;
}

bool PacketBuffer::slotAt(int index, MediaPacket& packet) const {
    if (!slotUsed(index)) return false;
    packet = slots[index];
    return true;
}
