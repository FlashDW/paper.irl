import ActivityKit

/// What the app and the lock screen (two programs to iOS) both call the drawing under way.
struct DrawingAttributes: ActivityAttributes {
    typealias ContentState = DrawingNow
    /// The page's id for the trip.
    var trip: Double
}
