import java.sql.*;

/** Seeds static-parking-only fixtures in one isolated HTTP acceptance database. */
public final class SeedStaticParkingHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            long customerId = scalar(c, "SELECT id FROM customer_profile WHERE user_id=1 LIMIT 1");
            long vehicleId = scalar(c, "SELECT id FROM vehicle WHERE asset_status='active' AND operation_status='available' ORDER BY id LIMIT 1");
            try (PreparedStatement site = c.prepareStatement(
                    "INSERT INTO parking_site(name,city,address,status,capacity,operator_id) VALUES(?,?,?,?,?,1)", Statement.RETURN_GENERATED_KEYS)) {
                site.setString(1, "HTTP验收静态停放场地"); site.setString(2, "TestCity");
                site.setString(3, "HTTP acceptance address"); site.setString(4, "active"); site.setInt(5, 10);
                site.executeUpdate();
                try (ResultSet keys = site.getGeneratedKeys()) {
                    keys.next();
                    long siteId = keys.getLong(1);
                    try (PreparedStatement pkg = c.prepareStatement(
                            "INSERT INTO parking_package(site_id,name,months,price,status,operator_id) VALUES(?,?,1,100.00,'active',1)", Statement.RETURN_GENERATED_KEYS)) {
                        pkg.setLong(1, siteId); pkg.setString(2, "HTTP验收月套餐"); pkg.executeUpdate();
                        try (ResultSet packageKeys = pkg.getGeneratedKeys()) {
                            packageKeys.next();
                            System.out.println("STATIC_PARKING_HTTP_FIXTURE_PASS customerId=" + customerId
                                    + " vehicleId=" + vehicleId + " packageId=" + packageKeys.getLong(1));
                        }
                    }
                }
            }
        }
    }

    private static long scalar(Connection c, String sql) throws SQLException {
        try (Statement s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
            if (!r.next()) throw new IllegalStateException("Fixture query returned no row: " + sql);
            return r.getLong(1);
        }
    }
}
