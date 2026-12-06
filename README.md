# Multi-Source Streaming Software

A 3rd-semester Data Structures & Algorithms (DSA) C++ project implementing a modular multi-source streaming engine.

## Project Modules & Data Structures

- **Buffer Module** (`src/buffer/`): Circular Queue / Ring Buffer
- **Routing Module** (`src/routing/`): Priority Queue (Min/Max Heap) & Graph Routing
- **Playback Module** (`src/playback/`): Doubly Linked List & Stack
- **Lookup Module** (`src/lookup/`): Hash Table & Trie

## Project Structure

```text
multi-source-streaming-dsa/
├── .gitignore
├── README.md
└── src/
    ├── main.cpp
    ├── buffer/
    │   └── PacketBuffer.h
    ├── routing/
    │   └── SourceRouter.h
    ├── playback/
    │   └── PlaybackManager.h
    └── lookup/
        └── StreamLookup.h
```

## Build & Run

```bash
g++ -std=c++17 src/main.cpp -o streaming_engine
./streaming_engine
```
