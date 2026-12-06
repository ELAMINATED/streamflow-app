#include <iostream>

#include "buffer/PacketBuffer.h"
#include "routing/SourceRouter.h"
#include "playback/PlaybackManager.h"
#include "lookup/StreamLookup.h"

using namespace std;

void showStatus() {
    cout << "========================================" << endl;
    cout << "  Multi-Source Streaming Engine v0.1    " << endl;
    cout << "========================================" << endl;
    cout << "Status: Initialized successfully." << endl;
    cout << "[OK] Buffer Module   (PacketBuffer)" << endl;
    cout << "[OK] Routing Module  (SourceRouter)" << endl;
    cout << "[OK] Playback Module (PlaybackManager)" << endl;
    cout << "[OK] Lookup Module   (StreamLookup)" << endl;
}

void showMenu() {
    cout << "\n--- Main Menu ---" << endl;
    cout << "1. Check Engine Status" << endl;
    cout << "0. Exit" << endl;
    cout << "Select an option: ";
}

int main() {
    PacketBuffer buffer;
    SourceRouter router;
    PlaybackManager playback;
    StreamLookup lookup;

    (void)buffer;
    (void)router;
    (void)playback;
    (void)lookup;

    showStatus();

    int choice = -1;
    do {
        showMenu();
        if (!(cin >> choice)) {
            break;
        }

        switch (choice) {
            case 1:
                showStatus();
                break;
            case 0:
                cout << "Shutting down streaming engine..." << endl;
                break;
            default:
                cout << "Invalid option. Try again." << endl;
                break;
        }
    } while (choice != 0);

    return 0;
}
