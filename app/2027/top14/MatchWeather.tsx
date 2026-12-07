import type { Weather } from './weather';

// An icon and the temperature at kick-off; the rest on hover
const MatchWeather = ({ weather }: { weather?: Weather }) => {
  if (!weather) return null;
  const place = weather.unknownStadium
    ? `${weather.stadium} is not a known stadium: weather of the home club's ground`
    : weather.stadium;
  if (weather.indoor) {
    return (
      <span
        className="text-xs text-slate-400"
        title={[place, 'Played under a roof'].filter(Boolean).join('\n')}
      >
        🏟️ indoor
      </span>
    );
  }
  const title = [
    ...(place ? [place] : []),
    `${weather.isForecast ? 'Forecast' : 'On the day (weather model)'}: ${
      weather.label
    }`,
    `${weather.temperature}°C at kick-off`,
    `${weather.rain} mm of rain during the match`,
    `Gusts up to ${weather.gusts} km/h`,
  ].join('\n');
  return (
    <span className="whitespace-nowrap text-xs text-slate-600" title={title}>
      <span role="img" aria-label={weather.label}>
        {weather.icon}
      </span>{' '}
      {weather.temperature}°{weather.unknownStadium ? ' ⚠️' : ''}
    </span>
  );
};

export default MatchWeather;
