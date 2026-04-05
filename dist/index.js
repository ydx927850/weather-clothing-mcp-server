#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, ErrorCode, McpError, } from "@modelcontextprotocol/sdk/types.js";
// Weather code descriptions (WMO codes)
const WEATHER_CODES = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow fall",
    73: "Moderate snow fall",
    75: "Heavy snow fall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
};
// Get coordinates from city name
async function getCoordinates(cityName) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=en&format=json`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new McpError(ErrorCode.InternalError, `Geocoding API error: ${response.statusText}`);
    }
    const data = await response.json();
    if (!data.results || data.results.length === 0) {
        throw new McpError(ErrorCode.InvalidParams, `City "${cityName}" not found`);
    }
    const result = data.results[0];
    const displayName = result.admin1
        ? `${result.name}, ${result.admin1}, ${result.country}`
        : `${result.name}, ${result.country}`;
    return {
        lat: result.latitude,
        lon: result.longitude,
        displayName,
    };
}
// Get weather data from Open-Meteo API
async function getWeather(lat, lon) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new McpError(ErrorCode.InternalError, `Weather API error: ${response.statusText}`);
    }
    return await response.json();
}
// Generate clothing recommendations based on weather
function getClothingRecommendation(temp, weatherCode, humidity, windSpeed) {
    const recommendations = [];
    const weatherDesc = WEATHER_CODES[weatherCode] || "Unknown weather";
    // Temperature-based recommendations
    if (temp <= -10) {
        recommendations.push("🧥 Heavy down jacket or parka (essential)");
        recommendations.push("🧣 Scarf, hat, and gloves (essential)");
        recommendations.push("👖 Thermal underwear and thick pants");
        recommendations.push("👢 Insulated waterproof boots");
    }
    else if (temp <= 0) {
        recommendations.push("🧥 Warm winter coat or down jacket");
        recommendations.push("🧣 Scarf and gloves recommended");
        recommendations.push("👖 Warm pants or jeans with thermal layer");
        recommendations.push("👢 Warm boots or thick socks with shoes");
    }
    else if (temp <= 10) {
        recommendations.push("🧥 Warm jacket or coat");
        recommendations.push("👕 Sweater or fleece underneath");
        recommendations.push("👖 Long pants");
        recommendations.push("👟 Closed-toe shoes or light boots");
    }
    else if (temp <= 18) {
        recommendations.push("🧥 Light jacket or cardigan");
        recommendations.push("👕 Long-sleeve shirt or thin sweater");
        recommendations.push("👖 Jeans or casual pants");
        recommendations.push("👟 Sneakers or casual shoes");
    }
    else if (temp <= 25) {
        recommendations.push("👕 T-shirt or light long-sleeve");
        recommendations.push("👖 Light pants, jeans, or skirts");
        recommendations.push("👟 Comfortable walking shoes");
        recommendations.push("🧴 Consider bringing a light layer for air-conditioned spaces");
    }
    else if (temp <= 32) {
        recommendations.push("👕 Light, breathable T-shirt");
        recommendations.push("🩳 Shorts or light skirt/dress");
        recommendations.push("👟 Sandals or breathable shoes");
        recommendations.push("🧴 Sunscreen and sunglasses");
        recommendations.push("🧢 Hat for sun protection");
    }
    else {
        recommendations.push("👕 Very light, loose, breathable clothing");
        recommendations.push("🩳 Shorts and tank tops");
        recommendations.push("👡 Sandals");
        recommendations.push("🧴 Sunscreen (essential), sunglasses, and hat");
        recommendations.push("💧 Stay hydrated - carry water");
    }
    // Weather condition adjustments
    if (weatherCode >= 51 && weatherCode <= 67) {
        // Rain conditions
        recommendations.push("☔ Umbrella or raincoat recommended");
        recommendations.push("👟 Waterproof shoes preferred");
    }
    else if (weatherCode >= 71 && weatherCode <= 86) {
        // Snow conditions
        recommendations.push("🧤 Waterproof gloves");
        recommendations.push("👢 Waterproof boots with good traction");
    }
    else if (weatherCode >= 95) {
        // Thunderstorm
        recommendations.push("⛈️ Avoid outdoor activities if possible");
        recommendations.push("☔ Rain gear essential");
    }
    // Wind adjustments
    if (windSpeed > 30) {
        recommendations.push("💨 Windy - secure loose items, avoid loose clothing");
    }
    else if (windSpeed > 15) {
        recommendations.push("💨 Light wind - consider a windbreaker");
    }
    // Humidity adjustments
    if (humidity > 80 && temp > 25) {
        recommendations.push("💧 High humidity - it may feel hotter than actual temperature");
        recommendations.push("👕 Choose moisture-wicking fabrics if possible");
    }
    return recommendations;
}
// Create server instance
const server = new Server({
    name: "weather-clothing-mcp-server",
    version: "1.0.0",
}, {
    capabilities: {
        tools: {},
    },
});
// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "get_weather",
                description: "Get current weather information for a city. Returns temperature, humidity, wind speed, weather condition, and forecast data.",
                inputSchema: {
                    type: "object",
                    properties: {
                        city: {
                            type: "string",
                            description: "City name (e.g., 'Beijing', 'New York', 'Tokyo')",
                        },
                    },
                    required: ["city"],
                },
            },
            {
                name: "get_clothing_recommendation",
                description: "Get clothing recommendations based on current weather conditions for a city. Takes into account temperature, weather conditions, humidity, and wind speed.",
                inputSchema: {
                    type: "object",
                    properties: {
                        city: {
                            type: "string",
                            description: "City name (e.g., 'Beijing', 'New York', 'Tokyo')",
                        },
                    },
                    required: ["city"],
                },
            },
            {
                name: "get_weather_and_clothing",
                description: "Get both weather information and clothing recommendations for a city in one call. Provides comprehensive weather data along with suggested attire.",
                inputSchema: {
                    type: "object",
                    properties: {
                        city: {
                            type: "string",
                            description: "City name (e.g., 'Beijing', 'New York', 'Tokyo')",
                        },
                    },
                    required: ["city"],
                },
            },
        ],
    };
});
// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (!args || typeof args.city !== "string") {
        throw new McpError(ErrorCode.InvalidParams, "City parameter is required");
    }
    const city = args.city;
    try {
        // Get coordinates for the city
        const { lat, lon, displayName } = await getCoordinates(city);
        // Get weather data
        const weatherData = await getWeather(lat, lon);
        const current = weatherData.current;
        const weatherDesc = WEATHER_CODES[current.weather_code] || "Unknown";
        if (name === "get_weather") {
            const dailyForecast = weatherData.daily.time.map((date, i) => ({
                date,
                max_temp: weatherData.daily.temperature_2m_max[i],
                min_temp: weatherData.daily.temperature_2m_min[i],
                condition: WEATHER_CODES[weatherData.daily.weather_code[i]] || "Unknown",
            }));
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            location: displayName,
                            current: {
                                temperature: `${current.temperature_2m}°C`,
                                feels_like: `${current.apparent_temperature}°C`,
                                humidity: `${current.relative_humidity_2m}%`,
                                wind_speed: `${current.wind_speed_10m} km/h`,
                                condition: weatherDesc,
                                weather_code: current.weather_code,
                            },
                            forecast: dailyForecast,
                        }, null, 2),
                    },
                ],
            };
        }
        if (name === "get_clothing_recommendation") {
            const recommendations = getClothingRecommendation(current.temperature_2m, current.weather_code, current.relative_humidity_2m, current.wind_speed_10m);
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            location: displayName,
                            current_conditions: {
                                temperature: `${current.temperature_2m}°C`,
                                feels_like: `${current.apparent_temperature}°C`,
                                condition: weatherDesc,
                            },
                            clothing_recommendations: recommendations,
                        }, null, 2),
                    },
                ],
            };
        }
        if (name === "get_weather_and_clothing") {
            const recommendations = getClothingRecommendation(current.temperature_2m, current.weather_code, current.relative_humidity_2m, current.wind_speed_10m);
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            location: displayName,
                            current_weather: {
                                temperature: `${current.temperature_2m}°C`,
                                feels_like: `${current.apparent_temperature}°C`,
                                humidity: `${current.relative_humidity_2m}%`,
                                wind_speed: `${current.wind_speed_10m} km/h`,
                                condition: weatherDesc,
                            },
                            clothing_recommendations: recommendations,
                            today_forecast: {
                                max_temp: `${weatherData.daily.temperature_2m_max[0]}°C`,
                                min_temp: `${weatherData.daily.temperature_2m_min[0]}°C`,
                                condition: WEATHER_CODES[weatherData.daily.weather_code[0]] || "Unknown",
                            },
                        }, null, 2),
                    },
                ],
            };
        }
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }
    catch (error) {
        if (error instanceof McpError) {
            throw error;
        }
        throw new McpError(ErrorCode.InternalError, `Error fetching weather data: ${error instanceof Error ? error.message : String(error)}`);
    }
});
// Start server
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Weather Clothing MCP Server running on stdio");
}
main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
});
