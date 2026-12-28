package com.gimpoco.hecate;

import static android.health.connect.HealthPermissions.READ_ACTIVE_CALORIES_BURNED;
import static android.health.connect.HealthPermissions.READ_STEPS;

import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.units.Energy;
import android.os.OutcomeReceiver;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.function.Consumer;

@RequiresApi(34)
@CapacitorPlugin(name = "JourneyHealth", permissions = {
    @Permission(alias = "steps", strings = {READ_STEPS}),
    @Permission(alias = "energy", strings = {READ_ACTIVE_CALORIES_BURNED})
})
public class JourneyHealthPlugin extends Plugin {
    private boolean granted(String permission) {
        return getContext().checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void connect(PluginCall call) {
        requestPermissionForAliases(new String[]{"steps", "energy"}, call, "connected");
    }

    @PermissionCallback
    private void connected(PluginCall call) {
        if (granted(READ_STEPS) || granted(READ_ACTIVE_CALORIES_BURNED)) call.resolve();
        else call.reject("Allow steps or active calories in Health Connect.", "HEALTH_ACCESS");
    }

    @PluginMethod
    public void totals(PluginCall call) {
        Long start = call.getLong("startedAt");
        Long end = call.getLong("finishedAt");
        if (start == null || end == null || start <= 0 || end <= start || end > System.currentTimeMillis()) {
            call.reject("Expected a valid journey time range.", "HEALTH_RANGE");
            return;
        }
        HealthConnectManager manager = getContext().getSystemService(HealthConnectManager.class);
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder()
            .setStartTime(Instant.ofEpochMilli(start)).setEndTime(Instant.ofEpochMilli(end)).build();
        if (!granted(READ_STEPS)) {
            if (granted(READ_ACTIVE_CALORIES_BURNED)) readEnergy(manager, range, new JSObject(), call);
            else call.reject("Allow steps or active calories in Health Connect.", "HEALTH_ACCESS");
            return;
        }

        readSteps(manager, range, call, result -> {
            if (granted(READ_ACTIVE_CALORIES_BURNED)) readEnergy(manager, range, result, call);
            else call.resolve(result);
        });
    }

    @PluginMethod
    public void dailySteps(PluginCall call) {
        if (!granted(READ_STEPS)) {
            call.resolve(new JSObject());
            return;
        }
        ZonedDateTime now = ZonedDateTime.now();
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder()
            .setStartTime(now.toLocalDate().atStartOfDay(now.getZone()).toInstant())
            .setEndTime(now.toInstant()).build();
        readSteps(getContext().getSystemService(HealthConnectManager.class), range, call, call::resolve);
    }

    private void readSteps(HealthConnectManager manager, TimeInstantRangeFilter range, PluginCall call,
                           Consumer<JSObject> onSuccess) {
        AggregateRecordsRequest<Long> request = new AggregateRecordsRequest.Builder<Long>(range)
            .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build();
        try {
            manager.aggregate(request, getContext().getMainExecutor(), new OutcomeReceiver<>() {
                public void onResult(AggregateRecordsResponse<Long> result) {
                    JSObject values = new JSObject();
                    Long steps = result.get(StepsRecord.STEPS_COUNT_TOTAL);
                    if (steps != null) values.put("steps", steps);
                    onSuccess.accept(values);
                }
                public void onError(HealthConnectException error) {
                    call.reject("Health Connect could not read steps.", "HEALTH_READ", error);
                }
            });
        } catch (SecurityException error) {
            call.reject("Health Connect steps access changed.", "HEALTH_ACCESS", error);
        }
    }

    private void readEnergy(HealthConnectManager manager, TimeInstantRangeFilter range, JSObject values, PluginCall call) {
        AggregateRecordsRequest<Energy> request = new AggregateRecordsRequest.Builder<Energy>(range)
            .addAggregationType(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL).build();
        try {
            manager.aggregate(request, getContext().getMainExecutor(), new OutcomeReceiver<>() {
                public void onResult(AggregateRecordsResponse<Energy> result) {
                    Energy energy = result.get(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL);
                    if (energy != null) values.put("kcal", energy.getInCalories() / 1000.0);
                    call.resolve(values);
                }
                public void onError(HealthConnectException error) {
                    call.reject("Health Connect could not read active calories.", "HEALTH_READ", error);
                }
            });
        } catch (SecurityException error) {
            call.reject("Health Connect energy access changed.", "HEALTH_ACCESS", error);
        }
    }
}
