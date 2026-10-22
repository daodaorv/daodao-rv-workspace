import java.sql.*;

/** Verifies the isolated authenticated pickup -> return -> acceptance closure. */
public final class VerifyFulfillmentHttpDatabase {
    public static void main(String[] args) throws Exception {
        if (args.length < 7) throw new IllegalArgumentException("host port database user [password] orderId pickupTaskId returnTaskId");
        boolean hasPassword = args.length >= 8;
        String password = hasPassword ? args[4] : "";
        int offset = hasPassword ? 1 : 0;
        long orderId = Long.parseLong(args[4 + offset]);
        long pickupTaskId = Long.parseLong(args[5 + offset]);
        long returnTaskId = Long.parseLong(args[6 + offset]);
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            String orderStatus = scalar(c, "SELECT status FROM order_header WHERE id=?", orderId);
            String pickupStatus = scalar(c, "SELECT status FROM fulfillment_task WHERE id=? AND task_type='pickup'", pickupTaskId);
            String returnStatus = scalar(c, "SELECT status FROM fulfillment_task WHERE id=? AND task_type='return'", returnTaskId);
            int pickupRecords = count(c, "SELECT COUNT(*) FROM fulfillment_pickup_record WHERE task_id=? AND order_id=?", pickupTaskId, orderId);
            int returnRecords = count(c, "SELECT COUNT(*) FROM fulfillment_return_record WHERE task_id=? AND order_id=?", returnTaskId, orderId);
            int acceptances = count(c, "SELECT COUNT(*) FROM fulfillment_acceptance_record WHERE task_id=? AND order_id=?", returnTaskId, orderId);
            if (!"completed".equals(orderStatus) || !"completed".equals(pickupStatus) || !"completed".equals(returnStatus)
                    || pickupRecords != 1 || returnRecords != 1 || acceptances != 1) {
                throw new IllegalStateException("FULFILLMENT_DB_CHECK_FAILED order=" + orderStatus + " pickup=" + pickupStatus
                        + " return=" + returnStatus + " pickupRecords=" + pickupRecords + " returnRecords=" + returnRecords + " acceptances=" + acceptances);
            }
            System.out.println("FULFILLMENT_DB_CHECK_PASS orderId=" + orderId + " pickupTaskId=" + pickupTaskId + " returnTaskId=" + returnTaskId);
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
            try (ResultSet r = p.executeQuery()) { return r.next() ? r.getString(1) : null; }
        }
    }
}
