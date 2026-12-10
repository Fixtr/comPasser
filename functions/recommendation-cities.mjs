// Search boundaries and weather locations are server-owned, never supplied by a prompt.
export const RECOMMENDATION_CITIES = {
  seoul: ['Seoul',37.5665,126.978,35,['Seoul','서울특별시']],
  busan: ['Busan',35.1796,129.0756,40,['Busan','부산광역시']],
  jeju: ['Jeju',33.3617,126.5292,55,['Jeju','Jeju-do','제주특별자치도']],
  incheon: ['Incheon',37.4563,126.7052,55,['Incheon','인천광역시']],
  daegu: ['Daegu',35.8714,128.6014,40,['Daegu','대구광역시']],
  daejeon: ['Daejeon',36.3504,127.3845,35,['Daejeon','대전광역시']],
  tokyo: ['Tokyo',35.6762,139.6503,45,['Tokyo','東京都']],
  kyoto: ['Kyoto',35.0116,135.7681,30,['Kyoto','Kyoto City','京都市']],
  osaka: ['Osaka',34.6937,135.5023,25,['Osaka','Osaka City','大阪市']],
  fukuoka: ['Fukuoka',33.5902,130.4017,25,['Fukuoka','Fukuoka City','福岡市']],
  sapporo: ['Sapporo',43.0618,141.3545,30,['Sapporo','Sapporo City','札幌市']],
  paris: ['Paris',48.8566,2.3522,25,['Paris']],
  nice: ['Nice',43.7102,7.262,20,['Nice']],
  taipei: ['Taipei',25.033,121.5654,25,['Taipei','Taipei City','臺北市','台北市']],
  bangkok: ['Bangkok',13.7563,100.5018,35,['Bangkok','Krung Thep Maha Nakhon','กรุงเทพมหานคร']],
  hanoi: ['Hanoi',21.0278,105.8342,35,['Hanoi','Hà Nội']],
  danang: ['Da Nang',16.0544,108.2022,30,['Da Nang','Đà Nẵng','Thành phố Đà Nẵng']],
  singapore: ['Singapore',1.3521,103.8198,35,['Singapore']],
  rome: ['Rome',41.9028,12.4964,30,['Rome','Roma']],
  barcelona: ['Barcelona',41.3874,2.1686,25,['Barcelona']],
  london: ['London',51.5074,-0.1278,40,['London','Greater London']],
  newyork: ['New York',40.7128,-74.006,35,['New York','New York City','Brooklyn','Queens','Bronx','Staten Island','Manhattan']],
  losangeles: ['Los Angeles',34.0522,-118.2437,55,['Los Angeles','Santa Monica']],
  sanfrancisco: ['San Francisco',37.7749,-122.4194,25,['San Francisco']],
  lasvegas: ['Las Vegas',36.1699,-115.1398,35,['Las Vegas','Paradise','Winchester']],
  chicago: ['Chicago',41.8781,-87.6298,35,['Chicago']],
  washingtondc: ['Washington DC',38.9072,-77.0369,25,['Washington','District of Columbia']],
  honolulu: ['Honolulu',21.3099,-157.8581,35,['Honolulu']],
};

// Catalogue points are search-boundary centres; override where that is not a town (Jeju's is Hallasan).
export const CITY_DOWNTOWNS = { jeju: [33.4996, 126.5312] };
