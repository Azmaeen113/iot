#include "led_controller.h"
#include "config.h"
#include <Arduino.h>
#include <string.h>

struct LedPin {
  const char* entity;
  uint8_t pin;
  bool state;
};

static LedPin leds[] = {
  {"doctor", LED_DOCTOR_PIN, false},
  {"nurse", LED_NURSE_PIN, false},
  {"utility", LED_UTILITY_PIN, false},
  {"food", LED_FOOD_PIN, false},
};

void ledBegin() {
  for (auto& l : leds) {
    pinMode(l.pin, OUTPUT);
    digitalWrite(l.pin, LOW);
    l.state = false;
  }
  Serial.println("[LED] Initialized doctor/nurse/utility/food GPIOs");
}

static void writeLed(LedPin& l, bool on) {
  if (l.state == on) return;
  l.state = on;
  digitalWrite(l.pin, on ? HIGH : LOW);
  Serial.printf("[LED] %s → %s\n", l.entity, on ? "ON" : "OFF");
}

void ledSetLocal(const char* entity, bool on) {
  for (auto& l : leds) {
    if (strcmp(l.entity, entity) == 0) {
      writeLed(l, on);
      return;
    }
  }
}

void ledSetFromFirebase(bool doctor, bool nurse, bool utility, bool food) {
  writeLed(leds[0], doctor);
  writeLed(leds[1], nurse);
  writeLed(leds[2], utility);
  writeLed(leds[3], food);
}

void ledLoop(unsigned long now) {
  (void)now;
}
