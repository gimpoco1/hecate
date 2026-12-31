import Capacitor
import HealthKit

@objc(JourneyHealthPlugin)
final class JourneyHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "JourneyHealthPlugin"
    let jsName = "JourneyHealth"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dailySteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "totals", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()
    private let steps = HKQuantityType(.stepCount)
    private let energy = HKQuantityType(.activeEnergyBurned)

    @objc func connect(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.unavailable("Apple Health is unavailable on this device.")
            return
        }
        store.requestAuthorization(toShare: [], read: [steps, energy]) { completed, error in
            if let error {
                call.reject(error.localizedDescription, "HEALTH_ACCESS", error)
            } else if completed {
                // HealthKit does not disclose whether read access was granted.
                call.resolve()
            } else {
                call.reject("Apple Health could not complete the access request.", "HEALTH_ACCESS")
            }
        }
    }

    @objc func dailySteps(_ call: CAPPluginCall) {
        let end = Date()
        let start = Calendar.current.startOfDay(for: end)
        Task {
            do {
                var values: JSObject = [:]
                if let count = try await sum(steps, start: start, end: end) {
                    values["steps"] = count.doubleValue(for: .count()).rounded()
                }
                call.resolve(values)
            } catch {
                call.reject(error.localizedDescription, "HEALTH_READ", error)
            }
        }
    }

    @objc func totals(_ call: CAPPluginCall) {
        guard let from = call.getDouble("startedAt"), let to = call.getDouble("finishedAt"),
              from.isFinite, to.isFinite, from > 0, to > from, to <= Date().timeIntervalSince1970 * 1000 else {
            call.reject("Expected a valid journey time range.", "HEALTH_RANGE")
            return
        }
        let start = Date(timeIntervalSince1970: from / 1000)
        let end = Date(timeIntervalSince1970: to / 1000)
        Task {
            do {
                var values: JSObject = [:]
                if let count = try await sum(steps, start: start, end: end) {
                    values["steps"] = count.doubleValue(for: .count()).rounded()
                }
                if let calories = try await sum(energy, start: start, end: end) {
                    values["kcal"] = calories.doubleValue(for: .kilocalorie())
                }
                call.resolve(values)
            } catch {
                call.reject(error.localizedDescription, "HEALTH_READ", error)
            }
        }
    }

    // One bucket bounded by the journey avoids crediting an entire overlapping sample.
    private func sum(_ type: HKQuantityType, start: Date, end: Date) async throws -> HKQuantity? {
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end)
        let interval = DateComponents(second: max(1, Int(end.timeIntervalSince(start))))
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: predicate,
                                                    options: .cumulativeSum, anchorDate: start, intervalComponents: interval)
            query.initialResultsHandler = { _, collection, error in
                if let error, (error as? HKError)?.code != .errorNoData {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: collection?.statistics(for: start)?.sumQuantity())
                }
            }
            store.execute(query)
        }
    }
}
