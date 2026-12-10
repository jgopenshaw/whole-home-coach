package com.podcoach.recorder;

/** 7-byte ADTS header: AAC-LC, 16 kHz (index 8), mono. Same framing as the iOS recorder. */
final class Adts {
    private Adts() {}

    static byte[] header(int payload) {
        int full = payload + 7;
        int profile = 1, freq = 8, chan = 1;
        byte[] h = new byte[7];
        h[0] = (byte) 0xFF;
        h[1] = (byte) 0xF1;
        h[2] = (byte) ((profile << 6) | (freq << 2) | (chan >> 2));
        h[3] = (byte) (((chan & 3) << 6) | ((full >> 11) & 0x3));
        h[4] = (byte) ((full >> 3) & 0xFF);
        h[5] = (byte) (((full & 7) << 5) | 0x1F);
        h[6] = (byte) 0xFC;
        return h;
    }
}
