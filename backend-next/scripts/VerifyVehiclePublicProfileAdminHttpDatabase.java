import java.sql.*;

/** Verifies the isolated vehicle public-profile admin write and audit closure. */
public final class VerifyVehiclePublicProfileAdminHttpDatabase {
    public static void main(String[] args) throws Exception {
        if (args.length < 6) throw new IllegalArgumentException("host port database user [password] vehicleId operatorId");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        boolean passwordOmitted = args.length == 6;
        String password = passwordOmitted ? "" : args[4];
        int vehicleIndex = passwordOmitted ? 4 : 5;
        int operatorIndex = passwordOmitted ? 5 : 6;
        long vehicleId = Long.parseLong(args[vehicleIndex]);
        long operatorId = Long.parseLong(args[operatorIndex]);
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            try (PreparedStatement p = c.prepareStatement("SELECT status,seats,basic_insurance,gallery_json FROM vehicle_public_profile WHERE vehicle_id=?")) {
                p.setLong(1, vehicleId);
                try (ResultSet rs = p.executeQuery()) {
                    if (!rs.next() || !"published".equals(rs.getString("status")) || rs.getInt("seats") != 6
                            || rs.getBigDecimal("basic_insurance").compareTo(new java.math.BigDecimal("120.00")) != 0
                            || !rs.getString("gallery_json").contains("gallery-admin")) {
                        throw new IllegalStateException("vehicle public profile update/status was not persisted");
                    }
                }
            }
            try (PreparedStatement p = c.prepareStatement("SELECT COUNT(*) FROM business_audit_log WHERE domain='vehicle-public' AND entity_id=? AND operator_id=?")) {
                p.setLong(1, vehicleId);
                p.setLong(2, operatorId);
                try (ResultSet rs = p.executeQuery()) {
                    rs.next();
                    if (rs.getInt(1) < 4) throw new IllegalStateException("vehicle public profile audit entries are incomplete");
                }
            }
        }
        System.out.println("VEHICLE_PUBLIC_PROFILE_ADMIN_DB_CHECK_PASS vehicleId=" + vehicleId);
    }
}
