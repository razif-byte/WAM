#ifndef WAM_CONFIG_H
#define WAM_CONFIG_H

// Node Identity: Set WAM_NODE_ROLE to 1 for TX (Microphone) or 2 for RX (Speaker)
#define WAM_NODE_ROLE_TX 1
#define WAM_NODE_ROLE_RX 2
#define WAM_NODE_ROLE WAM_NODE_ROLE_RX

#define WAM_DEVICE_ID "esp32s3-rx-01"
#define WAM_DEVICE_NAME "ESP32-S3 Speaker 1"
#define WAM_FIRMWARE_VERSION "1.0.0-esp32s3"

// Primary Wi-Fi Router Credentials (STA Mode)
#define WAM_WIFI_SSID "YOUR_ROUTER_SSID"
#define WAM_WIFI_PASSWORD "YOUR_ROUTER_PASSWORD"

// SoftAP Provisioning / Maintenance Fallback
#define WAM_SOFTAP_SSID "WAM-ESP32-SETUP"
#define WAM_SOFTAP_PASSWORD "wamsetup123"

// WAM V1.0 Linux Server (e.g. ThinkPad X250 LAN IP)
#define WAM_SERVER_IP "192.168.1.50"
#define WAM_UDP_AUDIO_PORT 5004
#define WAM_UDP_TELEMETRY_PORT 5005

// Audio Wire Format (PCM16 Mono 16kHz, 320 samples = 20ms)
#define WAM_SAMPLE_RATE 16000
#define WAM_FRAME_SAMPLES 320
#define WAM_HEADER_BYTES 16
#define WAM_PACKET_BYTES (WAM_HEADER_BYTES + WAM_FRAME_SAMPLES * 2)

// ESP32-S3 I2S Pinout (Adjust to your wiring)
#define I2S_BCLK_PIN 4
#define I2S_LRCK_PIN 5
#define I2S_DATA_IN_PIN 6   // Digital MEMS Mic (INMP441 / ICS-43434)
#define I2S_DATA_OUT_PIN 7  // I2S Amp / DAC (MAX98357A / PCM5102)
#define ANALOG_MIC_ADC_PIN 1

#endif
