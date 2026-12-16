export interface SensorData {
  device_id: string;
  firmware_version: string;
  timestamp_ms: number;

  ultrasonic_cm: Array<number | null>;
  ultrasonic_valid: boolean[];
  obstacle: boolean;

  water_raw: number | null;
  water_enabled: boolean;
  water_detected: boolean;

  tof_ok: boolean;
  tof_mm: number | null;
  ground_baseline_mm: number | null;
  ground_delta_mm: number | null;
  ground_alert: boolean;

  mpu_ok: boolean;
  accel_m_s2: number[];
  gyro_rad_s: number[];

  sos: boolean;
  local_alert: boolean;
  sensor_errors: string[];
}

const DEVICE_NAME = "NAVISAFE-ESP32";
const SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
const RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";

type TelemetryHandler = (data: SensorData) => void;
type StatusHandler = (connected: boolean) => void;

export async function connectNAVIS(
  onTelemetry: TelemetryHandler,
  onStatus: StatusHandler
) {
  const bluetooth = (navigator as any).bluetooth;

  if (!bluetooth) {
    throw new Error(
      "Web Bluetooth is unavailable. Open NAVIS in Chrome or Edge using HTTPS or localhost."
    );
  }

  let buffer = "";
  let device: any;
  let rx: any;
  let closed = false;

  try {
    device = await bluetooth.requestDevice({
      filters: [{ name: DEVICE_NAME }],
      optionalServices: [SERVICE_UUID],
    });

    device.addEventListener("gattserverdisconnected", () => {
      closed = true;
      buffer = "";
      onStatus(false);
    });

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);

    const tx = await service.getCharacteristic(TX_UUID);
    rx = await service.getCharacteristic(RX_UUID);

    const decoder = new TextDecoder("utf-8");

    const handleNotification = (event: any) => {
      const value: DataView | null = event.target.value;
      if (!value) return;

      buffer += decoder.decode(value, { stream: true });

      let newlineIndex = buffer.indexOf("\n");

      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);

        if (line) {
          try {
            const parsed = JSON.parse(line) as SensorData;

            if (parsed.device_id === DEVICE_NAME) {
              onTelemetry(parsed);
            }
          } catch (error) {
            console.warn("Invalid NAVIS telemetry:", error);
          }
        }

        newlineIndex = buffer.indexOf("\n");
      }
    };

    tx.addEventListener(
      "characteristicvaluechanged",
      handleNotification
    );

    await tx.startNotifications();
    onStatus(true);

    return {
      device,

      async writeCommand(command: "PING" | "SOS_CLEAR") {
        if (closed || !device?.gatt?.connected || !rx) {
          throw new Error("The NAVIS cane is no longer connected.");
        }

        const bytes = new TextEncoder().encode(command);

        if (typeof rx.writeValueWithResponse === "function") {
          await rx.writeValueWithResponse(bytes);
        } else {
          await rx.writeValue(bytes);
        }
      },

      async disconnect() {
        if (device?.gatt?.connected) {
          device.gatt.disconnect();
        }

        closed = true;
        buffer = "";
        onStatus(false);
      },
    };
  } catch (error) {
    try {
      if (device?.gatt?.connected) {
        device.gatt.disconnect();
      }
    } catch {
      // Preserve the original connection error.
    }

    throw error;
  }
}

