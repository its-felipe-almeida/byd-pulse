import type { Json, VehicleOverview } from "./types";

/**
 * Demo data shown when BYD_USERNAME / BYD_PASSWORD are not set (or BYD_DEMO=1).
 * Field names mirror the raw BYD payloads so the UI code path is the same.
 */
const DEMO_VIN = "LGXCE4CB0P0000000";

export function demoVehicles(): Json[] {
  return [
    {
      vin: DEMO_VIN,
      modelName: "DOLPHIN",
      outModelType: "BYD DOLPHIN",
      brandName: "BYD",
      autoAlias: "Meu Dolphin (demo)",
      autoPlate: "AA-12-BC",
      energyType: "0",
      totalMileage: 18342,
      picMainUrl: "",
      tboxVersion: "3",
      defaultCar: true,
    },
  ];
}

export function demoOverview(vin: string): VehicleOverview {
  const now = Date.now();
  const nowSec = Math.floor(now / 1000);
  return {
    demo: true,
    vin,
    vehicle: demoVehicles()[0],
    realtime: {
      onlineState: 1,
      connectState: 1,
      vehicleState: 0,
      elecPercent: 72,
      powerBattery: 72,
      enduranceMileage: 298,
      totalMileage: 18342,
      speed: 0,
      powerGear: 1,
      tempInCar: 27,
      mainSettingTempNew: 22,
      airRunState: 2,
      mainSeatHeatState: 1,
      mainSeatVentilationState: 1,
      copilotSeatHeatState: 1,
      copilotSeatVentilationState: 1,
      stearingWheelHeatState: 1,
      chargingState: 1,
      chargeState: 1,
      fullHour: 1,
      fullMinute: 35,
      chargePower: 6.6,
      chargePowerUnit: "kW",
      rate: -6.6,
      leftFrontDoor: 0,
      rightFrontDoor: 0,
      leftRearDoor: 0,
      rightRearDoor: 0,
      backCover: 0,
      forehold: 0,
      leftFrontDoorLock: 2,
      rightFrontDoorLock: 2,
      leftRearDoorLock: 2,
      rightRearDoorLock: 2,
      leftFrontWindow: 1,
      rightFrontWindow: 1,
      leftRearWindow: 1,
      rightRearWindow: 2,
      skylight: 1,
      leftFrontTirepressure: 2.5,
      rightFrontTirepressure: 2.5,
      leftRearTirepressure: 2.4,
      rightRearTirepressure: 2.2,
      tirePressUnit: 1,
      tirepressureSystem: 0,
      rapidTireLeak: 0,
      energyConsumption: "13.9",
      totalEnergy: "14.2kW·h/100km",
      recent50kmEnergy: "13.1kW·h/100km",
      nearestEnergyConsumption: "13.1",
      nearestEnergyConsumptionUnit: "kW·h/100km",
      powerSystem: 0,
      epb: 1,
      eps: 0,
      esp: 0,
      abs: 0,
      svs: 0,
      srs: 0,
      ect: 0,
      pwr: 2,
      sentryStatus: 4,
      batteryHeatState: 0,
      chargeHeatState: 0,
      upgradeStatus: 0,
      okLight: 0,
      time: nowSec - 120,
    },
    gps: {
      latitude: 38.7369,
      longitude: -9.1427,
      speed: 0,
      direction: 90,
      gpsTimeStamp: nowSec - 300,
    },
    energy: {
      selfGraph: {
        energyConsumption: ["12.8", "14.1", "13.5", "15.9", "12.2", "13.0", "13.1"],
        energyConsumptionUnit: "kWh/100km",
      },
      autoModelGraph: {
        energyConsumption: ["13.6", "13.9", "14.0", "14.3", "13.8", "13.7", "13.9"],
        energyConsumptionUnit: "kWh/100km",
      },
      cumulativeEnergyConsumption: {
        totalMileage: "18342",
        mileageUnit: "km",
        avgEvConsumption: "14.2",
        evUnit: "kWh/100km",
        avgOilConsumption: "--",
        oilUnit: "--",
      },
      nearestEnergyConsumption: {
        avgEvConsumption: "13.1",
        evConsumption: "6.55",
        evUnit: "kWh/100km",
        evValueUnit: "kW·h",
        driveDistribution: "86",
        airDistribution: "9",
        electDistribution: "3",
        otherDistribution: "2",
      },
      time: nowSec - 600,
    },
    charging: {
      soc: 72,
      chargingState: 1,
      connectState: 1,
      waitStatus: 0,
      fullHour: 1,
      fullMinute: 35,
      chargePower: 6.6,
      chargePowerUnit: "kW",
      updateTime: nowSec - 120,
    },
    maintenance: [
      { ro_no: "OS-2025-0912", total_mileage: 15020, last_balance_date: "2025-09-12", shop_name: "Concessionário BYD Exemplo", repair_type_code: "Revisão 15 000 km" },
      { ro_no: "OS-2024-1104", total_mileage: 10110, last_balance_date: "2024-11-04", shop_name: "Concessionário BYD Exemplo", repair_type_code: "Revisão 10 000 km" },
    ],
    notifications: [
      { pushId: 2, pushTime: now - 20 * 3600_000, messageGroup: 1, title: "Carregamento concluído", content: "BYD DOLPHIN terminou de carregar." },
      { pushId: 1, pushTime: now - 26 * 3600_000, messageGroup: 1, title: "Início do carregamento", content: "BYD DOLPHIN começou a carregar." },
    ],
    errors: {},
    fetchedAt: now,
  };
}

export { DEMO_VIN };
