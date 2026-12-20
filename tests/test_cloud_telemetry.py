import unittest
from unittest.mock import patch

from backend.cloud_telemetry import weather


class WeatherForecast(unittest.TestCase):
    def test_missing_temperatures_preserve_fog_cutoff(self):
        hourly = {"time": [0, 3600], "visibility": [800, 40],
                  "temperature_2m": [None], "dew_point_2m": []}
        with patch("backend.cloud_telemetry.fetch", return_value={"hourly": hourly}):
            result = weather({"lat": 28, "lng": 77}, 50, 60)
        self.assertEqual(result, {"visibility_m": 800, "cutoff_at": 3600})


class LiveAir(unittest.TestCase):
    def test_env_key(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from backend.air_key import openaq_key
        with TemporaryDirectory() as folder, patch.dict('os.environ',{},clear=True):
            path=Path(folder)/'.env'
            path.write_text('ignored=x\nopenaq = "test-value" # local\n')
            self.assertEqual(openaq_key(path),'test-value')
            with patch.dict('os.environ',OPENAQ_API_KEY='runtime'):
                self.assertEqual(openaq_key(path),'runtime')

    @patch.dict('os.environ',OPENAQ_API_KEY='fixture')
    @patch('backend.cloud_telemetry.fetch')
    def test_archived_stations_and_partial_failure(self,fetch):
        from backend.cloud_telemetry import stations
        from datetime import datetime,timezone
        def stamp(sec):
            return {'utc':datetime.fromtimestamp(sec,timezone.utc).isoformat()}
        def site(i,when):
            return dict(id=i,name='test',coordinates=dict(latitude=28,longitude=77),
                        datetimeLast=stamp(when),distance=i,
                        sensors=[dict(id=i,parameter=dict(id=2,units='µg/m³'))])
        fetch.side_effect=[dict(results=[site(i,1) for i in range(5)]+[site(6,99990),site(7,99960)]),
                           TimeoutError(),dict(results=[dict(sensorsId=7,datetime=stamp(t),value=60)
                                                        for t in (1,99900,100001)])]
        rows=stations(dict(lat=28,lng=77),100000)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['observed_at'],99900)
        self.assertEqual(rows[0]['station_id'],7)
        self.assertEqual(rows[0]['aqi'],100)
        self.assertEqual(fetch.call_count,3)
