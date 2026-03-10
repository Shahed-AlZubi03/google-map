export interface CountryRegion {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    altitude: number;
}

export const COUNTRIES: CountryRegion[] = [
    { id: 'USA', name: 'United States', latitude: 38.0, longitude: -97.0, altitude: 6000000 },
    { id: 'GBR', name: 'United Kingdom', latitude: 54.0, longitude: -2.0, altitude: 2500000 },
    { id: 'JOR', name: 'Jordan', latitude: 31.0, longitude: 36.0, altitude: 2000000 },
    { id: 'FRA', name: 'France', latitude: 46.0, longitude: 2.0, altitude: 3000000 },
    { id: 'DEU', name: 'Germany', latitude: 51.0, longitude: 10.0, altitude: 2500000 },
    { id: 'CHN', name: 'China', latitude: 35.0, longitude: 105.0, altitude: 7000000 },
    { id: 'JPN', name: 'Japan', latitude: 36.0, longitude: 138.0, altitude: 3000000 },
    { id: 'IND', name: 'India', latitude: 20.0, longitude: 77.0, altitude: 5000000 },
    { id: 'AUS', name: 'Australia', latitude: -25.0, longitude: 133.0, altitude: 6000000 },
    { id: 'BRA', name: 'Brazil', latitude: -10.0, longitude: -55.0, altitude: 7000000 },
    { id: 'CAN', name: 'Canada', latitude: 60.0, longitude: -95.0, altitude: 7000000 },
    { id: 'RUS', name: 'Russia', latitude: 60.0, longitude: 90.0, altitude: 8000000 },
    { id: 'ZAF', name: 'South Africa', latitude: -30.0, longitude: 25.0, altitude: 3000000 },
    { id: 'KSA', name: 'Saudi Arabia', latitude: 25.0, longitude: 45.0, altitude: 3000000 },
    { id: 'ARE', name: 'United Arab Emirates', latitude: 24.0, longitude: 54.0, altitude: 1500000 },
    { id: 'ISR', name: 'Israel', latitude: 31.5, longitude: 34.75, altitude: 1000000 },
    { id: 'EGY', name: 'Egypt', latitude: 26.0, longitude: 30.0, altitude: 3000000 },
    { id: 'IRN', name: 'Iran', latitude: 32.0, longitude: 53.0, altitude: 3500000 },
    { id: 'IRQ', name: 'Iraq', latitude: 33.0, longitude: 44.0, altitude: 2500000 },
    { id: 'SYR', name: 'Syria', latitude: 35.0, longitude: 38.0, altitude: 2000000 },
    { id: 'TUR', name: 'Turkey', latitude: 39.0, longitude: 35.0, altitude: 3000000 },
].sort((a, b) => a.name.localeCompare(b.name));
