class ApiError(Exception):
    """Raise anywhere in a route to return a clean JSON error."""

    def __init__(self, message, status=400, fields=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.fields = fields
