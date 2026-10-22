import java.sql.*;

/** Verifies the durable side effects of the authenticated rental HTTP flow. */
public final class VerifyRentalHttpDatabase {
    public static void main(String[] args) throws Exception {
        if (args.length < 6) throw new IllegalArgumentException("host port database user [password] orderId vehicleId");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        boolean hasPassword = args.length >= 7;
        String password = hasPassword ? args[4] : "";
        long orderId = Long.parseLong(hasPassword ? args[5] : args[4]);
        long vehicleId = Long.parseLong(hasPassword ? args[6] : args[5]);
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            String status = scalar(c, "SELECT status FROM order_header WHERE id=?", orderId);
            int snapshots = count(c, "SELECT COUNT(*) FROM order_amount_snapshot WHERE order_id=? AND amount_type='rental_total'", orderId);
            int released = count(c, "SELECT COUNT(*) FROM vehicle_operation_calendar WHERE vehicle_id=? AND source_type='order' AND source_id=? AND constraint_type='rental' AND status='cancelled'", vehicleId, orderId);
            int audits = count(c, "SELECT COUNT(*) FROM business_audit_log WHERE entity_type='order' AND entity_id=? AND action IN ('rental.order.create','rental.order.cancel')", orderId);
            if (!"cancelled".equals(status) || snapshots != 1 || released != 1 || audits != 2) {
                throw new IllegalStateException("RENTAL_DB_CHECK_FAILED status=" + status + " snapshots=" + snapshots + " released=" + released + " audits=" + audits);
            }
            System.out.println("RENTAL_DB_CHECK_PASS orderId=" + orderId + " vehicleId=" + vehicleId + " snapshots=" + snapshots + " released=" + released + " audits=" + audits);
        }
    }
    private static int count(Connection c, String sql, Object... values) throws SQLException {
        try (PreparedStatement p = c.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) p.setObject(i + 1, values[i]);
            try (ResultSet r = p.executeQuery()) { r.next(); return r.getInt(1); }
        }
    }
    private static String scalar(Connection c, String sql, Object... values) throws SQLException {
        try (PreparedStatement p = c.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) p.setObject(i + 1, values[i]);
            try (ResultSet r = p.executeQuery()) { r.next(); return r.getString(1); }
        }
    }
}
