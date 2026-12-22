/**
 * Geographic coordinate and radius validation helpers.
 */

function extractAndValidateCoordinates({ latitude, longitude } = {}) {
  if (
    latitude === undefined ||
    latitude === null ||
    latitude === '' ||
    longitude === undefined ||
    longitude === null ||
    longitude === ''
  ) {
    return {
      valid: false,
      error: 'Valid latitude and longitude coordinates are required.'
    };
  }

  const lat = Number(latitude);
  const lon = Number(longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      valid: false,
      error: 'Latitude and longitude must be valid finite numbers.'
    };
  }

  if (lat < -90 || lat > 90) {
    return {
      valid: false,
      error: 'Latitude must be between -90 and 90 degrees.'
    };
  }

  if (lon < -180 || lon > 180) {
    return {
      valid: false,
      error: 'Longitude must be between -180 and 180 degrees.'
    };
  }

  return {
    valid: true,
    latitude: lat,
    longitude: lon
  };
}

function validateRadius(radius) {
  if (radius === undefined || radius === null || radius === '') {
    return {
      valid: false,
      error: 'Search radius (in km) is required.'
    };
  }

  const parsed = Number(radius);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500) {
    return {
      valid: false,
      error: 'Search radius must be a valid number greater than 0 and at most 500 km.'
    };
  }

  return {
    valid: true,
    radius: parsed
  };
}

export {
  extractAndValidateCoordinates,
  validateRadius
};
