/**
 * WAM V1.0 — ESP32-S3 TX/RX Reference Firmware (Arduino / ESP-IDF)
 *
 * Implements:
 * - Wi-Fi STA connection with SoftAP maintenance fallback
 * - mDNS advertisement (_wam._udp on port 5004)
 * - PCM16 Mono 16kHz, 320-sample (20ms) UDP packet framing (16-byte WAM header)
 * - Telemetry & ping-pong RTT responder on UDP port 5005
 *
 * Note: Hardware bench testing is required for your specific I2S mic/amp board.
 */

#include <WiFi.h>
#include <WiFiUdp.h>
#include <ESPmDNS.h>
#include <driver/i2s.h>
#include "wam_config.h"

WiFiUDP audioUdp;
WiFiUDP telemetryUdp;

uint32_t txSequence = 0;
unsigned long lastTelemetryMs = 0;
int16_t pcmBuffer[WAM_FRAME_SAMPLES];
uint8_t packetBuffer[WAM_PACKET_BYTES];

void setupI2S() {
  i2s_config_t i2s_config = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | (WAM_NODE_ROLE == WAM_NODE_ROLE_TX ? I2S_MODE_RX : I2S_MODE_TX)),
    .sample_rate = WAM_SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 6,
    .dma_buf_len = WAM_FRAME_SAMPLES,
    .use_apll = false,
    .tx_desc_auto_clear = true,
    .fixed_mclk = 0
  };

  i2s_pin_config_t pin_config = {
    .bck_io_num = I2S_BCLK_PIN,
    .ws_io_num = I2S_LRCK_PIN,
    .data_out_num = (WAM_NODE_ROLE == WAM_NODE_ROLE_RX) ? I2S_DATA_OUT_PIN : I2S_PIN_NO_CHANGE,
    .data_in_num = (WAM_NODE_ROLE == WAM_NODE_ROLE_TX) ? I2S_DATA_IN_PIN : I2S_PIN_NO_CHANGE
  };

  i2s_driver_install(I2S_NUM_0, &i2s_config, 0, NULL);
  i2s_set_pin(I2S_NUM_0, &pin_config);
}

void setupWiFiAndMdns() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false); // Keep Wi-Fi latency low for 20ms UDP frames
  WiFi.begin(WAM_WIFI_SSID, WAM_WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 12000) {
    delay(250);
  }

  if (WiFi.status() != WL_CONNECTED) {
    // Fallback to SoftAP for provisioning & maintenance
    WiFi.mode(WIFI_AP);
    WiFi.softAP(WAM_SOFTAP_SSID, WAM_SOFTAP_PASSWORD);
  }

  if (MDNS.begin(WAM_DEVICE_ID)) {
    MDNS.addService("wam", "udp", WAM_UDP_AUDIO_PORT);
    MDNS.addServiceTxt("wam", "udp", "device_id", WAM_DEVICE_ID);
    MDNS.addServiceTxt("wam", "udp", "wam_role", (WAM_NODE_ROLE == WAM_NODE_ROLE_TX) ? "TX" : "RX");
    MDNS.addServiceTxt("wam", "udp", "fw", WAM_FIRMWARE_VERSION);
  }
}

void sendTelemetry() {
  String payload = "{\"deviceId\":\"" + String(WAM_DEVICE_ID) +
                   "\",\"role\":\"" + String((WAM_NODE_ROLE == WAM_NODE_ROLE_TX) ? "TX" : "RX") +
                   "\",\"signalStrength\":" + String(WiFi.RSSI()) +
                   ",\"firmwareVersion\":\"" + String(WAM_FIRMWARE_VERSION) + "\"}";
  telemetryUdp.beginPacket(WAM_SERVER_IP, WAM_UDP_TELEMETRY_PORT);
  telemetryUdp.print(payload);
  telemetryUdp.endPacket();
}

void handleTelemetryRx() {
  int packetSize = telemetryUdp.parsePacket();
  if (packetSize <= 0) return;
  char buf[256];
  int len = telemetryUdp.read(buf, sizeof(buf) - 1);
  if (len <= 0) return;
  buf[len] = '\0';
  String msg(buf);
  int idx = msg.indexOf("\"pingId\":\"");
  if (idx >= 0) {
    int start = idx + 10;
    int end = msg.indexOf("\"", start);
    if (end > start) {
      String pingId = msg.substring(start, end);
      String pong = "{\"pongId\":\"" + pingId + "\"}";
      telemetryUdp.beginPacket(telemetryUdp.remoteIP(), telemetryUdp.remotePort());
      telemetryUdp.print(pong);
      telemetryUdp.endPacket();
    }
  }
}

void setup() {
  Serial.begin(115200);
  setupWiFiAndMdns();
  setupI2S();
  audioUdp.begin(WAM_UDP_AUDIO_PORT);
  telemetryUdp.begin(WAM_UDP_TELEMETRY_PORT);
}

void loop() {
  handleTelemetryRx();

  if (millis() - lastTelemetryMs > 5000) {
    lastTelemetryMs = millis();
    sendTelemetry();
  }

#if WAM_NODE_ROLE == WAM_NODE_ROLE_TX
  size_t bytesRead = 0;
  i2s_read(I2S_NUM_0, pcmBuffer, sizeof(pcmBuffer), &bytesRead, portMAX_DELAY);
  if (bytesRead == sizeof(pcmBuffer)) {
    txSequence++;
    uint32_t ts = txSequence * 20;
    packetBuffer[0] = 'W';
    packetBuffer[1] = 'A';
    packetBuffer[2] = 0x11; // Version 1, Codec 1 (PCM16 Mono 16kHz)
    packetBuffer[3] = 0x00;
    packetBuffer[4] = (txSequence >> 24) & 0xFF;
    packetBuffer[5] = (txSequence >> 16) & 0xFF;
    packetBuffer[6] = (txSequence >> 8) & 0xFF;
    packetBuffer[7] = txSequence & 0xFF;
    packetBuffer[8] = (ts >> 24) & 0xFF;
    packetBuffer[9] = (ts >> 16) & 0xFF;
    packetBuffer[10] = (ts >> 8) & 0xFF;
    packetBuffer[11] = ts & 0xFF;
    packetBuffer[12] = 0x00;
    packetBuffer[13] = 0x01;
    packetBuffer[14] = (sizeof(pcmBuffer) >> 8) & 0xFF;
    packetBuffer[15] = sizeof(pcmBuffer) & 0xFF;
    memcpy(packetBuffer + WAM_HEADER_BYTES, pcmBuffer, sizeof(pcmBuffer));

    audioUdp.beginPacket(WAM_SERVER_IP, WAM_UDP_AUDIO_PORT);
    audioUdp.write(packetBuffer, WAM_PACKET_BYTES);
    audioUdp.endPacket();
  }
#else
  int len = audioUdp.parsePacket();
  if (len >= WAM_HEADER_BYTES + 2) {
    int n = audioUdp.read(packetBuffer, WAM_PACKET_BYTES);
    if (n > WAM_HEADER_BYTES && packetBuffer[0] == 'W' && packetBuffer[1] == 'A') {
      size_t bytesWritten = 0;
      i2s_write(I2S_NUM_0, packetBuffer + WAM_HEADER_BYTES, n - WAM_HEADER_BYTES, &bytesWritten, portMAX_DELAY);
    }
  }
#endif
}
