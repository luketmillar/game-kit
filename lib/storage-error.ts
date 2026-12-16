export class RoomStorageError extends Error {
  constructor(message = "Friend games are temporarily unavailable. Please try again shortly.") {
    super(message);
    this.name = "RoomStorageError";
  }
}
