function successResponse(res, data, message = 'Opération réussie', status = 200) {
  return res.status(status).json({
    success: true,
    message,
    data,
  });
}

function errorResponse(res, message = 'Une erreur est survenue', status = 500, errors = null) {
  return res.status(status).json({
    success: false,
    message,
    errors,
  });
}

module.exports = { successResponse, errorResponse };
